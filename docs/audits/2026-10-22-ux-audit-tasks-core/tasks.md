# Task results — 2026-10-22 cold task test (`/ux-audit tasks core`)

One row per job × tester. **Result** is the coordinator's, from the success check in
[`task-bank.md`](../../../.claude/skills/ux-audit/tasks/task-bank.md), not the tester's word: **unaided** (checked done,
no dead end), **detour** (checked done after a dead end, a hidden-only control or without the tester being able to
confirm it: *unconfirmed*). A run is classified by the controls its own path used: a hover-only control in the path
makes it a detour, while a Settings tab already open from the tester's earlier job counts as visible. **false done** (tester said done, check fails; none this run), **failed**. **Actions**
is the tester's count (clicks, keys, typing; 30 per job, 40 for K). **Looked first** is where they went before
anything else. Testers: **S** Postman switcher (owner) · **N** first-time developer (backend, can edit) · **Q** QA,
can't edit · **K** keyboard only (owner). Sessions S1 (degraded blindness, see README), S2, S2b, N1, N2, Q1, K1.

| Job | Who | Result | Actions | Looked first | Stuck point (short) | Finding |
|---|---|---|---|---|---|---|
| T-REQ-01 | S | unaided | 6 | "Or send a quick request" | Pretty view hides the titles ("4 fields" ×3); Enter doesn't send; "No base URL" chip | UX-response-tree-wrapped-list, UX-url-enter-no-send, UX-scratchpad-no-base-url-chip |
| T-REQ-01 | N | unaided | 6 | "Or send a quick request" | Pretty view hides the titles | UX-response-tree-wrapped-list |
| T-REQ-01 | Q | detour | 8 | Sidebar, Misc folder | Looked for a saved list request first; Pretty view | UX-response-tree-wrapped-list |
| T-REQ-02 | S | detour | 14 | "Save as Endpoint…" | "Import from cURL" dialog, no name; no Rename; host became `{{apiHost}}` and the request stopped sending | UX-scratchpad-save-flow, UX-row-actions-hover-only |
| T-REQ-02 | N | detour | 10 | "Save as Endpoint…" | Same three surprises | UX-scratchpad-save-flow, UX-row-actions-hover-only |
| T-REQ-03 | S | unaided | 6 | URL bar `?author=` | none (synced into Params) | — |
| T-REQ-03 | N | detour | 10 | Params tab | Saved request failed on `{{apiHost}}` with No Environment | UX-scratchpad-save-flow, UX-env-unselected-first-run |
| T-REQ-04 | S | detour | 16 | Create book, then Misc | Token copied by hand; summary strip "None · inherited" while Bearer set | UX-auth-strip-shows-saved |
| T-REQ-04 | N | detour | 22 | Create book → Auth | Tried Basic Auth with the email/password; Log in hidden in "Misc"; strip contradicts | UX-auth-strip-shows-saved |
| T-REQ-05 | S | unaided | 3 | `>_` next to Send | none | — |
| T-REQ-05 | K | **failed** | 14 | Shortcut list → Scratchpad | Copy/Edit as cURL do nothing in the Scratchpad | UX-scratchpad-no-curl-copy |
| T-CON-01 | S | unaided | 4 | Contract tab | Linking Book to a list response defaulted to Object | UX-contract-save-wrapped-list |
| T-CON-01 | N | detour | 7 | Contract tab | "0 fields", Create disabled with no reason; made duplicate resources | UX-contract-save-wrapped-list |
| T-CON-02 | N | unaided | 3 | Get book → Send | none ("Drift detected: 1 field" was very clear) | — |
| T-CON-02 | Q | unaided | 5 | Get book → Contract | No Environment first; Pretty hides that 1969 is a string | UX-env-unselected-first-run, UX-response-tree-wrapped-list |
| T-CON-03 | S | unaided | 4 | "Save as Example" | none | — |
| T-CON-03 | Q | unaided | 3 | "Save as Example" | none | — |
| T-VAR-01 | S | unaided | 3 | Top-bar environment select | Only the timing shows the switch | UX-env-switch-stale-response |
| T-VAR-01 | N | unaided | 4 | Top-bar environment select | Response doesn't show the URL called | UX-env-switch-stale-response |
| T-VAR-01 | Q | unaided | 5 | Top-bar environment select | Old response not marked stale | UX-env-switch-stale-response |
| T-VAR-01 | K | unaided | 6 | Ctrl+Shift+E (from the shortcut list) | Cycling is blind | — |
| T-VAR-02 | S | detour (hover) | 8 | Environment select (no manage entry) | Unlabeled `{ }` icon; empty-state text led to the hover path | VAR-OVERRIDE-ADD (evidence) |
| T-VAR-02 | Q | detour (hover) | 9 | `{ }` Variables panel | Hover popover showed "password = secret" | UX-variable-chip-secret-shown |
| T-VAR-03 | S | unaided | 8 | Variables → Project tab | "Added to 2 environments"; not listed afterwards | UX-project-variable-copies |
| T-VAR-03 | N | unaided | 8 | `{ }` Variables panel | Explanation only in a cut-off placeholder | UX-project-variable-copies |
| T-VAR-04 | S | detour | 6+ | Log in → Extractions | Template `$.token` matched nothing, silently | UX-extract-template-path |
| T-VAR-04 | N | detour | ~18 | Log in → Extractions | Same; no "Env" tab to check the value | UX-extract-template-path |
| T-VAR-04 | K | detour (unconfirmed) | 40 | Log in → Extractions | Same; budget spent looking for proof | UX-extract-template-path |
| T-AUTH-01 | S | detour | 13 | Hover gear → Settings → Auth | Had to look up the token variable's name; Save silent | UX-settings-entry-hidden, UX-settings-save-feedback |
| T-AUTH-01 | N | detour (hover) | 11 | The request's "None · inherited" strip | Auth tab says "inherited from the project" with no link; gear only on hover | UX-settings-entry-hidden |
| T-AUTH-02 | S | detour (unconfirmed) | ~24 | Settings → Login Token Automation | Nothing says it re-logs on its own; Refresh success silent | UX-token-automation-silent |
| T-PRJ-01 | S | unaided | 8 | Settings → Headers | "+" commits the row, no confirmation | UX-settings-save-feedback |
| T-PRJ-01 | N | unaided | 6 | Settings → Headers | Same | UX-settings-save-feedback |
| T-PRJ-02 | S | unaided | 7 | Settings → Members | Role picker defaults to Backend (can edit) | UX-member-role-default |
| T-PRJ-03 | N | unaided | 6 | "+" next to PROJECTS | Workspace switched; unasked environments | UX-project-create-side-effects |
| T-FLD-01 | S | **failed** | 28 | New-folder icon, then drag | Drag didn't register; no Move to…; moved the 4 seeded requests via Edit, ran out before List books | UX-endpoint-move-no-visible |
| T-FLD-01 | N | **failed** | 30 | New-folder icon, then drag | Same: 4 of 5 moved via Edit | UX-endpoint-move-no-visible |
| T-FLD-01 | K | **failed** | 35 | New-folder icon, row "…" | ~16 keys per move; focus leaves the tree | UX-endpoint-move-no-visible |
| T-FLD-02 | S | detour (hover) | 3 | Folder "…" (hover) | The "…" appears only on hover | UX-row-actions-hover-only |
| T-SRCH-01 | K | unaided | 5 | Ctrl+Shift+K (from the shortcut list) | First result not preselected; focus lands on env selector | UX-palette-focus |
| T-HIS-01 | N | detour (unconfirmed) | 4 | Create book → History | Can't tell whose failure is whose | UX-history-no-sender |
| T-HIS-01 | Q | unaided | 3 | Create book → History | No sender, no response headers | UX-history-no-sender |
| T-HIS-02 | S | detour | 5 | Create book → History | No one-click resend; resend adds today's header and token | UX-history-no-sender |
| T-WF-01 | Q | detour (unconfirmed) | 4 | Smoke test → Run | No pass/fail verdict without assertions | UX-workflow-run-view-scan (evidence) |
| T-WF-02 | S | unaided | 8 | Workflows "+" → Race template | Run tab greyed until Create | — |
| T-WF-02 | Q | detour | 24 | Workflows "+" → Race template | 5×401 with no hint; literal token saved in a shared step | UX-workflow-shared-literal-token |
| T-WF-03 | N | unaided | 23 | Workflows "+" → Blank | Race-only placeholders; no scroll to new step | UX-workflow-blank-copy |

**Totals:** 47 job runs: 23 unaided (49%), 20 detour (43%; 4 unconfirmed, 4 only through a hover-only control),
0 false done, 4 failed (9%). By tester: S 19 runs (10 unaided · 8 detour · 1 failed); N 15 (7 · 7 · 1); Q 8 (4 · 4 ·
0); K 5 (2 · 1 · 2).

**Jobs every tester who ran them finished unaided:** T-CON-02, T-CON-03, T-VAR-01, T-PRJ-01, T-PRJ-02, T-SRCH-01.
**Every tester failed:** T-FLD-01 (S and N moved the four seeded requests through the Edit dialog and ran out of
budget before the fifth; K moved one).
