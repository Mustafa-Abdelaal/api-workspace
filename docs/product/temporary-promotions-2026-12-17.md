# Temporary promotions, night of 2026-12-17

> **Read this first.** Everything the night run was allowed to build. The promotion ends **2026-12-18 00:30**; after that, anything still unbuilt is not promoted any more. Built items are on local `main`, not pushed.

For each row, decide: keep, change, or revert (built), or promote or demote (not built). The last column is for the outcome and the commit.

**2026-12-22:** the owner re-approved every unbuilt row below for the resumed night run (`20261207-202833`). They are promoted until that run closes.

## Promoted for 24 hours (new tonight)

| Item | Size | Before tonight | What it is | Outcome |
|:--|:--|:--|:--|:--|
| UX-curl-paste-address-bar | S | new idea | Pasting a cURL command into the address bar fills the request | built, `1662f4db` |
| UX-use-as-variable-every-send | S | new idea | "Use as variable" can keep the variable updated on every send | built, `8bcffbac` |
| ENV-DUPLICATE | M | new idea | Duplicate an environment | |
| UX-folder-check-copy-results | S | new idea | Copy a folder check's results | |
| UX-project-check | S | new idea | Check every GET in a project | built, `99e5f263` |
| UX-workflow-step-bug-report | S | new idea | Copy a bug report from a failed Workflow thread | built, `15e00251` |
| UX-sidebar-folders-remembered | M | new idea | Sidebar remembers open folders and shows the opened endpoint | built, `8b4a94a8` |
| UX-raw-body-beautify | S | new idea | Beautify button for a Raw JSON body | built, `3f036df2` |
| UX-variables-filter | S | new idea | Filter the Variables panel by name | built, `6e7ad977` |
| FOLDER-DUPLICATE | M | new idea | Duplicate a folder with everything in it | |
| IAM-SSO-revoke-idle | S | proposed, not promoted | Daily job revokes sync codes of people who left | built, `c37c821c` |
| UX-bug-report-size-cap | S | proposed, not promoted | Cap bug report bodies by characters too | |
| UX-folder-check-send-body | S | proposed, not promoted | Check folder sends a GET's saved body | |
| UX-postman-query-param-masking | S | proposed, not promoted | Stop masking ordinary query params such as keyword | |
| UX-firefox-playwright-project | S | proposed, not promoted | Firefox project in the e2e container | |
| UX-new-request-tab-plus-rest | M | first slice shipped | Alt+T (or another free key) and several quick-request tabs | |
| UX-tree-readability | M | waiting for your design pick | Make the sidebar tree easier to read (worker picks the design) | |
| UX-response-structure-readability | M | waiting for your design pick | Make response structure readable at a glance (worker picks the design) | |

## Resumed (already promoted before tonight)

| Item | State before tonight | Outcome |
|:--|:--|:--|
| DYNAMIC-VARIABLES | shipped later (`3ac70e92`) | |
| REQUEST-WAIT-TIME | shipped later (`33244901`) | |
| UX-compare-environments-b | shipped later (`61e2167f`) | |
| UX-curl-import-binary-body | shipped later (`4523f64d`) | |
| UX-form-data-to-urlencoded-switch | stopped mid-check | built, `8bb872f1` |
| UX-restore-workflow-view-r | parked: checks failed after a rebase | built, `454eb39c` |
| UX-shipped-features-discoverability | parked: low memory | |
| UX-sidebar-double-click-keeps-tab | shipped later (`e3f2df66`) | |
| UX-workflow-file-upload-b | shipped later (`7e8eed78`) | |
| LOGIN-STAGE-MOTION-pulse-finish | queued, never started | built, `4816c207` |
| SYNC-SENDER-KIT-ENVIRONMENT | queued, never started | built, `e8349b8b` |
| UX-get-body-desktop-direct | queued, never started | built, `4996335c` |
| UX-link-resource-paginated-extra-keys | queued, never started | built, `69b40ac1` |
| UX-login-rename-box-shown-name | queued, never started | built, `82d310f2` |
| UX-logout-dialog-save-endpoints | queued, never started | built, `a8b62cbb` |
| UX-path-param-metadata | queued, never started | built, `6273af37` |
| UX-response-image-preview | queued, never started | built, `20babeea` |
| UX-shortcuts-caps-lock | queued, never started | built, `8e13378a` |
| UX-workflow-run-note-into-view | queued, never started | built, `53b3f72a` |
| UX-sidebar-same-name-hint-you | queued, never started | built, `37d0544e` |
| UX-remove-set-anime-effects-action | queued, never started | |

## Left out

- The three "more than 6 requests at once" items (server relay, desktop sender, local helper): your answer tonight was to leave them out.
- Items you had dropped, parked or declined.
- Tasks that are called by name (audits, live walks, the teammate session, the IAM registration).
