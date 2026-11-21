# Health — User Guide

The colored dot in the top bar tells you whether Postboy's backend (and its database) is reachable — useful context before you assume a failed request is your API's fault rather than Postboy's own backend being down or still starting up. **When everything is healthy there is no dot at all**; it appears only while something is wrong or still being checked.

| Color | Meaning |
|---|---|
| *(no dot)* | Backend and database are both healthy. |
| **Amber** | Still checking, or the backend is up but its database is still warming up — common right after the backend starts, especially on a database that spins down when idle. Usually resolves itself within a few seconds; just wait and the dot disappears. |
| **Red** | Backend isn't reachable at all. |

Click the dot to see more detail or retry the check manually. There's nothing to configure here — it's purely a status indicator.
