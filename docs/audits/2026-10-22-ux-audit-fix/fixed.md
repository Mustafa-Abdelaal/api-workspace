# Fixed — 2026-10-22 `/ux-audit fix`

Three P1 S findings from this morning's [cold task test](../2026-10-22-ux-audit-tasks-core/findings.md), picked by
severity, then reach (all Both), then effort, with one beginner-clarity fix (token automation), one power-user
efficiency/a11y fix (Move to…) and one secret leak. UX-settings-entry-hidden (also P1 S) wasn't picked: its two
options are different directions, so it needs the owner's call.

## UX-variable-chip-secret-shown — 61fe817

- **Root cause.** The chip popover rendered `${varKey} = ${value}` with no masking (`variableChips.tsx`), while the
  Variables panel masked the same names with `looksSecretLike`. The `{{` suggestions and a Workflow step's extract
  list showed values in clear too.
- **Change.** A secret-like name shows dots in the popover with an eye button (always reachable, even before the
  variable has a value); the own-value field is a password field until revealed; the reveal resets when the popover
  closes. The eye keeps focus in the field (mousedown preventDefault), so checking what you typed never saves it; a
  keyboard blur off the eye closes the popover. Suggestions and the extract list show a fixed 8 dots.
- **Review.** Reviewer CHANGES REQUESTED (2 Important: the popover stayed open with the secret shown after focusing
  the eye; clicking the eye mid-typing saved the half-typed value) → APPROVE. Product SHIP.

## UX-endpoint-move-no-visible — ba8f98a

- **Root cause.** The endpoint row's menus had no Move (`EndpointRow.tsx`), although folders did; drag was the only
  quick way.
- **Change.** **Move to…** in the "…" and right-click menus, plus a Move hover button in a wide sidebar (the cluster
  now switches at 290px). `EndpointMoveDialog` reuses `FolderTreePicker` and queries only while open. The move uses
  `useMoveEndpoint` through `mutateAsync` (the optimistic move unmounts the row, so `mutate` callbacks never ran: no
  toast, seen live), with the drag path's Undo. Focus goes to the moved row or the nearest visible folder on its path.
- **Review.** Reviewer CHANGES REQUESTED (3 Important: the 132px cluster overflowed 257–289px rows; focus fell to
  `<body>` for a folder inside a collapsed one; no test where the row really unmounts) → APPROVE. Product SHIP; its
  3 suggestions are UX-move-dialog-extra-step.

## UX-token-automation-silent — e03cf2c

- **Root cause.** `LoginTokenAutomationSection.tsx` was a bare heading; Refresh Token rendered only errors; the
  placeholders were a sample path that looked like a value and a cut-off sentence.
- **Change.** A summary line that matches the code (any Send while the token is empty, a Workflow run only when a
  step uses it, one retry after a 401 on a sent request); a success toast naming the variable and environment, and
  saying "your own" when the token went to the member's override (`RefreshAuthTokenResult.personal`); example
  placeholders; an Extractions pointer, shown for a login-token rule, that opens Project Settings → Auth.
- **Review.** Reviewer CHANGES REQUESTED (1 Important: "a request that needs it" was false for a single Send) →
  APPROVE. Product SHIP WITH CHANGES (toast didn't say where the token went; read-only view mentioned a button it
  lacks) → applied; UX-token-pointer-when-configured and UX-token-refresh-readonly backlogged.
