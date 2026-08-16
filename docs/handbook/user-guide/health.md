# Health — User Guide

The colored dot in the top bar tells you whether Postboy's backend (and its database) is reachable — useful context before you assume a failed request is your API's fault rather than Postboy's own backend being down or still starting up.

| Color | Meaning |
|---|---|
| **Green** | Backend and database are both healthy. |
| **Amber** | Backend is up, but its database is still warming up — common right after the backend starts, especially on a database that spins down when idle. Usually resolves itself within a few seconds; just wait and it'll turn green. |
| **Red** | Backend isn't reachable at all. |

Click the dot to see more detail or retry the check manually. There's nothing to configure here — it's purely a status indicator.
