# Docs Sync State

Bookmark for the `docs-sync` skill (CLAUDE.md Rule 11). Everything up to and including this commit has been checked against `README.md`'s Feature Guide and `docs/handbook/`. The next sync pass diffs `<last_synced_commit>..HEAD` and advances this value only after every doc edit that range needs is written.

last_synced_commit: a3217fd
<!-- 2026-12-25: NOT advanced, still a3217fd, since the older range was not rechecked here. Wrote the docs for the request
     wait time, the two-environment comparison, sidebar double-click, the cURL file body import, Workflow file upload, the
     built-in values and the several-shapes field check from their docs notes. -->
<!-- 2026-12-24: NOT advanced, still a3217fd, since the older range was not rechecked here. Wrote the docs for 566a97ff,
     d63904d9 and 94c06137 from their docs notes. -->
<!-- 2026-12-24: NOT advanced, still a3217fd, since the older range was not rechecked here. Wrote the docs for 926bb884,
     607531c0 and 18abf28e from their docs notes. -->
<!-- 2026-12-22: NOT advanced, still a3217fd. Wrote the docs the night run 20261207-202833 had left out, for 5cb5df87,
     b3b6316c, e8f50ca4, 08a05808, fc05e2b3 and 803f6678. -->
<!-- 2026-12-22 (docs writer, night run 20261207-202833, fifth batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README, handbook (user-guide folders, endpoints and folders visual guide; technical
     folders), features, backlog and stale-screenshots edits for 552d3221 (FOLDER-DUPLICATE). -->
<!-- 2026-12-22 (docs writer, night run 20261207-202833, fourth batch): NOT advanced, still a3217fd, since the older
     range was not rechecked here. Wrote the docs for 8b4a94a8, 99e5f263, 1662f4db and 15e00251. -->
<!-- 2026-12-22 (docs writer, night run 20261207-202833, third batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README, handbook (user-guide endpoints, scenario-suite, project-management),
     features, priorities, backlog (three shipped, one Proposed), promotions and stale-screenshots edits for 8bcffbac,
     3f036df2 and 6e7ad977. -->
<!-- 2026-12-22 (docs writer, night run 20261207-202833, later batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README, handbook (user-guide endpoints, folders, project-management and the
     history, endpoints-and-contract, folders and project-management visual guides; technical folders), features,
     feedback, priorities, backlog (four shipped) and stale-screenshots edits for 2b4a2d28, cbbb3af8, 52707649 and
     c7b6dc87. -->
<!-- 2026-12-22 (docs writer, night run 20261207-202833): NOT advanced, still a3217fd, since the older range was not
     rechecked here. Wrote the README, handbook (user-guide endpoints and folders; technical folders and history),
     features, feedback, priorities, backlog (four shipped, one Proposed) and stale-screenshots edits for ebbd6f57,
     893a04f1, a3b96d97 and 2757929b. -->
<!-- 2026-12-17 (docs writer, night run 20261207-202833, fourth batch of the day): NOT advanced, still a3217fd, since the
     older range was not rechecked here. Wrote the README, handbook (user-guide endpoints, scenario-suite and
     auth-accounts; technical scenario-suite and auth-accounts), features, feedback, priorities, backlog (three shipped,
     two Proposed) and temporary-promotions edits for a8b62cbb (UX-logout-dialog-save-endpoints), 454eb39c
     (UX-restore-workflow-view-r) and c37c821c (IAM-SSO-revoke-idle). No stale screenshot was added. -->
<!-- 2026-12-17 (docs writer, night run 20261207-202833, third batch of the day): NOT advanced, still a3217fd, since the
     older range was not rechecked here. Wrote the handbook (user-guide and technical endpoints and project-management),
     features, backlog (three shipped, two Proposed) and temporary-promotions edits for 4996335c
     (UX-get-body-desktop-direct), e8349b8b (SYNC-SENDER-KIT-ENVIRONMENT) and 82d310f2
     (UX-login-rename-box-shown-name). README needed no change. No stale screenshot was added. -->
<!-- 2026-12-17 (docs writer, night run 20261207-202833, second batch of the day): NOT advanced, still a3217fd, since the
     older range was not rechecked here. Wrote the README, handbook (user-guide and technical endpoints), features,
     backlog (three shipped, one Proposed) and temporary-promotions edits for 6273af37 (UX-path-param-metadata),
     20babeea (UX-response-image-preview) and 8e13378a (UX-shortcuts-caps-lock). No stale screenshot was added. -->
<!-- 2026-12-17 (docs writer, night run 20261207-202833): NOT advanced, still a3217fd, since the older range was not
     rechecked here. Wrote the README, handbook (user-guide and technical endpoints, project-management), features,
     backlog (three shipped, one Proposed) and temporary-promotions edits for 8bb872f1
     (UX-form-data-to-urlencoded-switch), 6159568b (UX-enrich-upgrade-to-form-data) and 69b40ac1
     (UX-link-resource-paginated-extra-keys). -->
<!-- 2026-12-08 (docs writer, night run 20261207-202833, third batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README, handbook (user-guide folders and visual-guide-folders; technical folders),
     features, feedback, priorities, backlog (one Proposed entry) and stale-screenshots edits for fa24b632
     (UX-folder-check). It adds a Zustand store (folderCheckStore); no ADR was written, since ADRs are outside this
     writer's files. -->
<!-- 2026-12-08 (docs writer, night run 20261207-202833, second batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README, handbook (user-guide auth-accounts, endpoints, history; technical
     auth-accounts, endpoints, project-management), features, feedback, priorities, backlog and stale-screenshots edits for
     cc2463ac and 91d44d5f (IAM-SSO-LOGIN slices 2 and 3) and 6d8b9618 (UX-copy-bug-report). 4ef5f2d9 (send to a second
     environment) was not part of this batch. docs/iam-sso.md is outside this writer's files and still says "Nothing here
     is built"; its decision 3 also needs the 30-day expiry rule. Slice 2 adds one migration (`iam_sessions`). -->
<!-- 2026-12-08 (docs writer, night run 20261207-202833): NOT advanced, still a3217fd, since the older range was not
     rechecked here. Wrote the README (Login with iSupply setup, Profile bullet), handbook (README index row; user-guide and
     technical auth-accounts, user-guide project-management export bullet, technical history), features, feedback,
     priorities, backlog and stale-screenshots edits for c0f10b8e (UX-legacy-example-credentials-cleanup), ac45da5b
     (IAM-SSO-LOGIN slice 1) and ee9d43bf (UX-effects-performance). The dev database and production get the Example
     clean-up and the two IAM column changes only when `php artisan migrate` runs there. -->
<!-- 2026-12-07 (docs writer, night run 20261206-210643, seventh batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README (Search everywhere command list, Account menu, anime effects list, new Split view
     bullet), handbook (README index row; user-guide endpoints, auth-accounts, coming-from-postman and
     visual-guide-endpoints-and-contract command list), features, feedback, priorities and backlog edits for e11891c4
     (UX-postman-map-palette-command), 05dd5f02 (SAKUGA-FX-2-import-scroll) and e5903ac0 (UX-split-view slice a). No screenshot
     is logged stale: none shows a tab's right-click menu, the Search everywhere command list or the import progress list.
     DESIGN.md's effects paragraph and the docs/plans/SAKUGA-FX-2.md catalogue row (import-row) are outside this writer's
     files and still to update; the Tune it count (65 effects) is not stated in the README or handbook. -->
<!-- 2026-12-07 (docs writer, night run 20261206-210643, sixth batch, Sakuga follow-ups): NOT advanced, still a3217fd, since the
     older range was not rechecked here. Wrote the README (Account menu bullet), handbook (user-guide auth-accounts and
     scenario-suite), features, priorities, backlog and stale-screenshots edits for 615cea6e (SAKUGA-FX-2-streak-in-store),
     1bec024c (SAKUGA-FX-2-slider) and 9d40961c (SAKUGA-FX-2-level-preview). The slider logged one stale-screenshot row
     (Profile Anime effects Volume and Tune it shots). -->
<!-- 2026-12-07 (docs writer, night run 20261206-210643, fifth UX batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README (Binary body, Responsive collapse, official project bullets), handbook (user-guide
     history, endpoints, project-management; technical history, auth-accounts), features, priorities and backlog edits for
     2dc4bdb0 (UX-binary-history-restore), dc89f97d (UX-drawer-escape-skip-handled) and d6042802 (DEFAULT-LOGIN-DEVICE-NAME).
     DEPLOYMENT.md section 11 (the --existing-only bullet) was not edited: it is outside the shared docs a docs writer may
     touch, so it still doesn't mention device_name. No screenshot is logged stale: none shows a Binary send in History, the
     drawer's Escape or the official project's Default login extra fields. -->
<!-- 2026-12-07 (docs writer, night run 20261206-210643, fourth UX batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README (Use this response bullet), handbook (user-guide endpoints and scenario-suite),
     features, priorities and backlog (one Proposed entry, UX-link-resource-paginated-extra-keys) edits for 60c942ea
     (UX-workflow-a11y-focus-rest), 9d94e677 (UX-send-blocked-banner-braces, tooltip only, no handbook change) and 4550ade3
     (UX-contract-save-paginated-extra-keys). No screenshot is logged stale: none shows a removed extract or assertion row,
     the Send blocked tooltip or a paginator Save as Resource with extra keys. -->
<!-- 2026-12-07 (docs writer, night run 20261206-210643, third UX batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README (Form-data body bullet), handbook (user-guide history, endpoints,
     project-management, scenario-suite; technical history, project-management), features, priorities and backlog (one
     Proposed entry, UX-urlencoded-history-repeated-keys) edits for 4168d866 (UX-form-data-history-rows), 4b847bc2
     (UX-workflow-step-auth-no-value-marker) and 8a4d5399 (UX-login-step-count-skip-deleted-workflows). No screenshot is
     logged stale: no History shot shows a Form-data send, and the Workflow step Auth shots use a name an earlier step
     extracts, which is never flagged. -->
<!-- 2026-12-07 (docs writer, night run 20261206-210643, second UX batch): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README (Import a collection, Binary body, Params/Headers/Auth unsaved bullet), handbook
     (user-guide endpoints and project-management; technical scenario-suite), features, feedback, priorities, backlog (two
     Proposed entries) and stale-screenshots edits for 4a1de6d7 (UX-variables-name-column-width, no handbook page claims a
     name width), 29a186f1 (UX-binary-body-import-curl) and 9b5d0c4e (UX-warn-unsaved-secret-drafts). -->
<!-- 2026-12-07 (docs writer, night run 20261206-210643, UX batch): NOT advanced, still a3217fd, since the older range was not
     rechecked here. Wrote the README (tabs paragraph, Workflow step body, Postman export, enum labels), handbook (user-guide
     endpoints, scenario-suite, project-management, visual-guide-endpoints-and-contract caption; technical endpoints,
     project-management, scenario-suite), features, feedback, priorities and backlog (four Proposed entries) edits for 07f8bea3
     (UX-restore-workflow-tabs), 6696f98f (UX-body-mode-file-upload-question), 3157c4d2 (UX-env-rename-local-silent), 893ba196
     (UX-firefox-effects-performance, no handbook change), 9156b41d (UX-import-fullscreen-layout, no handbook page covers it)
     and 344e8c43 (ENUM-LABELS-FROM-SYNC). docs/rules/frontend.md still says scenario tabs are excluded from tab persistence and
     lists the old body-method set (the docs writer may not edit rule files). No screenshot is logged stale: none shows a labelled
     enum, a Workflow tab reload or an environment rename error; the Contract-tab image 20 of visual-guide-endpoints-and-contract
     now shows the old "GET requests don't carry a body" wording if its text is visible. -->
<!-- 2026-12-06 (docs writer, night run 20261206-210643): NOT advanced, still a3217fd, since the older range was not rechecked
     here. Wrote the README (Log in / out and Account menu bullets), handbook (user-guide auth-accounts, admin, endpoints,
     coming-from-postman, visual-guide-endpoints-and-contract and visual-guide-workflows prose), features, feedback,
     priorities, backlog (one Proposed entry) and stale-screenshots edits for 0cf3da7c (BUNDLE-workflow-sidebar), a87f97d3
     (UX-account-menu-on-profile-and-admin) and 072a4268 (UX-postman-v21-import-required). -->
<!-- 2026-12-03 (docs writer, night run 20261202-092452, UX-response-timing-direct-sends): NOT advanced, still a3217fd,
     since the older range was not rechecked here. Wrote the README, user-guide and technical endpoints, features,
     priorities and backlog edits for b886e205. No screenshot changes (the listed breakdown shot is of the toolbar
     button, which looks the same). Its live walk is left to the run-end UI walk. -->
<!-- 2026-12-02 (docs writer, night run 20261202-092452, later items): NOT advanced, still a3217fd, since the older range
     was not rechecked here. Wrote the README, handbook (user-guide auth-accounts, endpoints, folders,
     project-management, visual-guide-endpoints-and-contract; technical endpoints), features, feedback, priorities,
     backlog and stale-screenshots edits for 45ca9cce (SAKUGA-FX-2 slice 9b), 7e6e3060 (slice 11 docs; its live walk is
     still open) and af6e589c (UX-file-upload-body-c). -->
<!-- 2026-12-02 (docs writer, night run 20261202-092452): NOT advanced, still a3217fd, since the older range was not
     rechecked here. Wrote the README, handbook (user-guide auth-accounts, endpoints, folders, history,
     project-management, scenario-suite; technical endpoints, folders, history), features, feedback, priorities, backlog
     and stale-screenshots edits for 4aa1f634 (SAKUGA-FX-2 slice 10), 7775fd42 (UX-file-upload-body-b), c87873e6
     (UX-workflow-a11y-focus-names) and 0d180356 (UX-endpoint-selection-shift-arrows). -->
<!-- 2026-12-02 (docs writer, night run 20261130-041702): NOT advanced, still a3217fd, since the older range was not
     rechecked here. SAKUGA-FX-2 slice 1 (e3a6d190) needs no shared doc: nothing new was visible. UX-file-upload-body-a
     (20fe04b8): README, user-guide endpoints, history, project-management and scenario-suite, technical endpoints and
     history, features, feedback, priorities, backlog (one Proposed entry) and stale-screenshots are written. -->
<!-- 2026-12-02 (docs writer, SAKUGA-FX-2 slice 2): NOT advanced, still a3217fd, for the same reason. Wrote the README, handbook
     (user-guide auth-accounts, admin, endpoints, scenario-suite, visual-guide-getting-started and
     visual-guide-endpoints-and-contract prose), DESIGN.md (the switch sentence), features, stale-screenshots and plan-status
     edits for 6f07c8e5 (SAKUGA-FX-2 slice 2: level picker, Sound switch, Profile section, power-up). The account menu and
     Profile page shots are listed in stale-screenshots.md. -->
<!-- 2026-11-30 (night run docs writer, 20261125-205726, sixth pass): NOT advanced, still a3217fd, for the same reason. This
     pass wrote the README, handbook (user-guide endpoints; technical endpoints), backlog, priorities and features edits for
     52913fd6 (UX-response-timing-redirects) and 650b50f9 (UX-response-save-binary), plus one proposed backlog item
     (UX-response-image-preview). No guide image shows the response-time popover or a binary response's Body tab. -->
<!-- 2026-11-30 (night run docs writer, 20261125-205726, fifth pass): NOT advanced, still a3217fd, for the same reason. This
     pass wrote the README, handbook (user-guide auth-accounts, endpoints, scenario-suite, visual-guide-getting-started and
     visual-guide-endpoints-and-contract prose), backlog, priorities and features edits for 36f9cf70
     (UX-tabs-preview-setting), 9ae3813b (UX-workflow-polish-nits-rest) and 74d0ab9b (UX-contract-save-paginated-response),
     plus two proposed backlog items from their reviews. No guide image shows the account menu's item list, the Run blocked
     banner or the extract dialog of a paginator body. -->
<!-- 2026-11-30 (night run docs writer, 20261125-205726, fourth pass): NOT advanced, still a3217fd, for the same reason. This
     pass wrote the README, handbook (user-guide auth-accounts, project-management, scenario-suite and
     visual-guide-project-management prose; technical project-management and scenario-suite), backlog, priorities,
     features, feedback and stale-screenshots edits for 26ae9054 (UX-login-label-all-endpoints-everywhere), 126dfe82
     (UX-workflow-rerun-failed-redacted-check) and fd86ecd7 (LOGIN-STAGE-MOTION-blink); the default-area label shots of
     visual-guide-project-management are listed in stale-screenshots.md. -->
<!-- 2026-11-26 (night run docs writer, 20261125-205726, third pass): NOT advanced, still a3217fd, for the same reason. This
     pass wrote the README, handbook (user-guide history, endpoints, visual-guide-endpoints-and-contract prose; technical
     history), backlog, priorities, features and stale-screenshots edits for 6054c1eb (UX-recent-sends-pinned) and a9cb3af9
     (UX-recent-sends-search); no guide image shows a typed Search everywhere result. -->
<!-- 2026-11-26 (night run docs writer, 20261125-205726, second pass): NOT advanced, still a3217fd, for the same reason. This
     pass wrote the README, handbook (user-guide auth-accounts, endpoints), backlog, priorities, features and feedback edits
     for eda397d2 (SAKUGA-FX b4), c289f7e1 (UX-import-shortcut-ctrl-o) and 97e3f495 (UX-env-switch-stale-response-c); no
     guide image shows the field-rule tick, the theme effect, the shortcut list or the No Environment marker. -->
<!-- 2026-11-26 (night run docs writer, 20261125-205726): NOT advanced, still a3217fd, for the same reason. This pass wrote
     the README, handbook (user-guide auth-accounts, history, project-management, scenario-suite and visual-guide-history
     prose; technical history), backlog, priorities, features and feedback edits for b528c7d9 (SAKUGA-FX b1, no visible
     change), 2a188447 (SAKUGA-FX b2), 5f0709f0 (SAKUGA-FX b3), 65829ac0 (UX-sidebar-same-name-owner-hint), 39820acf
     (SYNC-SENDER-KIT), 4efca6e6 (OFFICIAL-PROJECT-STARTER-WORKFLOWS) and 34243d17 (HIST-MASK-URL-SECRETS), plus one
     stale-screenshots row (admin/15-verified-badge-sidebar.png, the same-named sidebar hint); no guide image shows the
     Integrations row, the starter Workflows or a secret-bearing History URL. DEPLOYMENT.md (official-project rerun now seeds Workflows) is outside this writer's files. -->
<!-- 2026-11-25 (night run docs writer, 20261124-213607, second pass): NOT advanced, still a3217fd, for the same reason. This
     pass wrote the README, handbook (user-guide endpoints, project-management, visual-guide-getting-started and
     visual-guide-workflows prose; technical auth-accounts, endpoints), backlog, priorities, features, feedback and
     stale-screenshots edits for fab0d6f7 (POSTBOY-API-PROJECT b) and 3af15a8a (SYNC-ERROR-EXAMPLES). -->
<!-- 2026-11-25 (night run docs writer, 20261124-213607): NOT advanced, still a3217fd, for the same reason. This pass wrote the
     README, handbook (user-guide endpoints, folders, project-management, visual-guide-getting-started and
     visual-guide-endpoints-and-contract prose; technical auth-accounts, endpoints, scenario-suite), backlog, priorities,
     features and stale-screenshots edits for 966defce (BUNDLE-address-bar), a4ccae56 (UX-sync-query-param-samples),
     e20f059c (BUNDLE-sidebar-menus), 768b4507 (POSTBOY-API-PROJECT a), 0d5d4e73 (BUNDLE-scratchpad) and b82ec14d
     (UX-restore-tabs-after-reload). docs/source-sync.md (sample field, reserved key) is outside this writer's files. -->
<!-- 2026-11-22 (night run docs writer, eighth pass): NOT advanced, still a3217fd, for the same reason. This pass wrote the
     README, handbook (user-guide scenario-suite and visual-guide-workflows; technical scenario-suite), backlog, priorities,
     features and stale-screenshots edits for 3b0e839c (UX-workflow-rerun-from-chosen-step). -->
<!-- 2026-11-22 (night run docs writer, seventh pass): NOT advanced, still a3217fd, for the same reason. This pass wrote the
     README, handbook (user-guide scenario-suite, endpoints and visual-guide-history prose), backlog, priorities, features
     and stale-screenshots edits for 9e0cdbc0 (BUNDLE-workflow-history), ece4e296 (UX-workflow-run-render-cost, no visible
     change) and 65053f44 (UX-postman-code-snippets). -->
<!-- 2026-11-22 (night run docs writer, sixth pass): NOT advanced, still a3217fd, for the same reason. This pass wrote the
     README (shortcuts table and clause, environment picker), handbook (user-guide endpoints and project-management;
     technical project-management), backlog, priorities and features edits for 026d0e2f (UX-skip-to-request), 230e19a4
     (ENV-NONE-SERVER-SELECTION) and c7814d40 (AUTH-CONFIG-LEGACY-REMOVE). No visual-guide screenshot shows the Shortcuts
     dialog, so none is stale. -->
<!-- 2026-11-22 (night run docs writer, fifth pass): NOT advanced, still a3217fd, for the same reason. This pass wrote the
     README, handbook (user-guide health, auth-accounts, endpoints, project-management, scenario-suite, visual-guide-getting-started
     and visual-guide-admin prose; technical health, endpoints, scenario-suite), backlog, priorities, features, feedback and
     stale-screenshots edits for 7db11c82 (BUNDLE-tabs), b3af419f (UX-pasted-token-warning), 9e64ffd8
     (UX-new-post-opens-unsaved), 993d931b (UX-top-bar-labels), 5dcce110 (UX-project-create-side-effects), 6cb0b23c
     (BUNDLE-workflow-editor) and db15eb1f (UX-sample-id-from-variable). -->
<!-- 2026-11-19 (night run docs writer, fourth pass): NOT advanced, still a3217fd, for the same reason. This pass wrote the
     README, handbook (user-guide endpoints and visual-guide-endpoints-and-contract; technical endpoints), backlog,
     priorities, features, feedback and stale-screenshots edits for 7d265d5f (BUNDLE-response-body), 98472d70
     (BUG-store-trigger-replays-on-remount) and fe556c53 (UX-contract-save-wrapped-list). ADR 030's one-line amendment
     for the wrapped-list exception is still to write (the docs writer may not edit ADRs). -->
<!-- 2026-11-16 (night run docs writer, third pass): NOT advanced, still a3217fd, for the same reason. This pass wrote the
     README, handbook (user-guide endpoints, folders, history, project-management, visual-guide-history and
     visual-guide-endpoints-and-contract prose; technical endpoints, folders, history, project-management), backlog,
     priorities, features, feedback and stale-screenshots edits for 88398df4 (UX-response-search-and-raw), 918d6963
     (UX-endpoint-move-no-visible), 8ddea221 (BUNDLE-history-followups), d12405a0 (BUNDLE-empty-workspace), bc1ece94
     (BUNDLE-logins), 0a03ba6b (BUNDLE-history-reading), aed89f17 (BUNDLE-postman-credential-leaks) and 89ec51a7
     (OPENAPI-FORM-BODY-RAW). -->
<!-- 2026-11-16 (night run docs writer, second pass): NOT advanced, still a3217fd, for the same reason. This pass wrote the
     README, handbook (user-guide endpoints, project-management, scenario-suite; technical project-management,
     scenario-suite), backlog, priorities, features, feedback and stale-screenshots edits for bdc96751
     (UX-workflow-run-as-for-one-run), 64d2ddbd (BUNDLE-sync-enrich) and 8d517493 (UX-422-mark-body-rows). -->
<!-- 2026-11-16 (night run docs writer): NOT advanced, still a3217fd, for the same reason as the 2026-11-15 note below. This pass
     wrote the README, handbook (user-guide auth-accounts, endpoints, history, project-management, the three visual guides'
     prose; technical endpoints and history), backlog, priorities, features, feedback and stale-screenshots edits for
     87e4b74b (LOGIN-STAGE-MOTION-f), a114c584 (BUNDLE-response-header) and 626f67f9 (BUNDLE-variables-panel). -->
<!-- 2026-11-15 (Search everywhere commands, workflow dry-run chain, called-URL line, sync folder fragmentation): NOT advanced,
     still a3217fd. This pass wrote the README, handbook, ADR 029, source-sync, backlog, priorities, features, feedback and
     stale-screenshots edits for 3283f51a + 19c37f35 (UX-search-everywhere-commands, UX-search-word-order,
     UX-postman-shortcut-map), ddb866f8 (UX-workflow-dryrun-chain), bd9a439e (UX-env-switch-stale-response-b) and 638d7c4a
     (UX-sync-folder-fragmentation). The value stays because a3217fd..HEAD is 141 commits (the sync bookmark was not moved
     since 2026-11-02), and most of the commits between carry their own "Update the docs for ..." commits that this pass did
     not re-check: advance it only after a pass that diffs a3217fd..bd9a439e. -->
<!-- 2026-11-02 (VAR-SECRET-FLAG): advanced 239703e..a3217fd; every code commit in the range carries its own Docs: line
     (the one "none" is the Docker image change, no user-visible effect). The Secret switch commit on top carries its
     own README (Variables panel bullet, Workflow "Credentials stay masked"), user and technical project-management
     (Secret switch, export), technical scenario-suite, features.md, feedback.md, backlog, priorities and
     stale-screenshots edits. -->
<!-- 2026-10-29 (UX-auth-tab-switch-inline + UX-area-picker-owner-labels): advanced 1168ec4..239703e; 239703e
     (UX-history-no-sender) carries its own docs. The uncommitted slices on top (the Auth tab's inherited name as a login
     menu; owner labels in the area folder picker) carry their own README (auth areas bullet), user and technical
     project-management, backlog, priorities and features.md edits. No visual-guide screenshot shows an Auth tab's
     inherited line with several logins or the area picker with other areas' rows, so none is stale. -->
<!-- 2026-10-29 (UX-history-no-sender): advanced 3a84664..1168ec4; 1168ec4 (AUTH-AREAS-5) carries its own docs. The uncommitted
     slice on top (History rows record and show who sent them, Mine | Everyone filter, default Everyone) carries its own
     README (History bullet), user and technical history, ADR 039 note, backlog, priorities, feedback and features.md
     edits. No visual-guide screenshot shows a History header of an endpoint with several senders, so none is stale. -->
<!-- 2026-10-28 (AUTH-AREAS-5): advanced 87752af..3a84664; 3a84664 (AUTH-AREAS-4) carries its own docs. The uncommitted
     slice on top (History rows name the login a request was sent with; a Workflow step's Run as picker, pre-flight login
     per picked login, the login per step in the plan, the run view and a saved run) carries its own README (auth areas
     bullet, Workflows step list, History bullet), user and technical scenario-suite, user and technical history, ADR 039
     note, backlog, priorities and features.md edits. No visual-guide screenshot shows a step's Auth section with more
     than one login or a History row of a project with several logins, so none is stale. -->
<!-- 2026-10-28 (AUTH-AREAS-4): advanced 16dec2a..87752af; 87752af (AUTH-AREAS-3) carries its own docs. The uncommitted
     slice on top (top-bar login switcher, palette Switch login, Alt+Shift+L) carries its own README (Feature Guide and
     shortcuts table), user and technical project-management, backlog, priorities, feedback and features.md edits. No
     visual-guide screenshot shows the top bar with more than one login, so none is stale. -->
<!-- 2026-10-28 (AUTH-AREAS-3, finished): adds user endpoints and user scenario-suite edits (Inherit names your active
     login; a login failure quotes the response's message) to the list below. -->
<!-- 2026-10-27 (AUTH-AREAS-3): advanced fdea8cb..16dec2a; 16dec2a (AUTH-AREAS-2) carries its own docs. The uncommitted
     slice on top (`inherit` resolves through the endpoint's area to the person's active login everywhere a request is
     sent; every login logs itself in; tokens always in the person's own override) carries its own README, user and
     technical project-management, user and technical scenario-suite, technical endpoints, visual-guide-project-management
     prose, backlog, priorities, feedback and features.md edits. Screenshots 10 and 17 already logged stale get notes. -->
<!-- 2026-10-27 (AUTH-AREAS-2): advanced d350576..fdea8cb; fdea8cb (AUTH-AREAS-1) carries its own docs. The uncommitted
     slice on top (Project Settings → Auth lists areas, what they cover and their logins, each login with its auth and
     Login Token Automation) carries its own README, user and technical project-management, visual-guide-project-management
     prose, backlog, priorities, feedback and features.md edits. The Auth tab screenshots 10, 11, 12, 16 and 17 are
     logged in docs/stale-screenshots.md. -->
<!-- 2026-10-27 (AUTH-AREAS-1): advanced 4525657..d350576; d350576 (HIST-MASK B, UX-send-redacted-placeholder) carries
     its own docs. The uncommitted slice on top (auth areas and logins backend; Default Auth and Login Token Automation
     moved into each project's Default login, one login setup for every environment) carries its own README, user and
     technical project-management, visual-guide-project-management prose, DEPLOYMENT.md, backlog, priorities, feedback and features.md edits. The Login Token Automation screenshots
     still match: the section looks the same, it now shows one setup whichever environment is active. -->
<!-- 2026-10-26 (batch HIST-MASK B + UX-send-redacted-placeholder): advanced 3b248a0..4525657; e662f35 carries its own
     docs, 2feba1e (Stop hook, README line) and 4525657 (ADR 039, backlog, product docs) change no app behavior. The
     uncommitted slices on top (migration masking old History rows, Examples and Workflow runs; Send pauses on a
     `[redacted]` placeholder with Send anyway) carry their own README, user/technical history, user/technical endpoints,
     user/technical scenario-suite, backlog, priorities, feedback and features.md edits. No visual-guide screenshot shows
     an old row's unmasked secret or the Run view's banner area after a Send, so none is stale. -->
<!-- 2026-10-24 (HIST-MASK-REQ): advanced 3b8fd33..3b248a0; 3b248a0 (Scratchpad Save as Endpoint dialog and cURL
     actions) carries its own docs. The uncommitted slice on top (History and Save as Example mask the request body's
     credential fields and credential-named variables; Load into Run, Open and a Workflow step seeded from an Example
     put the value back) carries its own README, user/technical history, user/technical endpoints, visual-guide-history
     prose, backlog, priorities and features.md edits. No visual-guide screenshot shows a stored request body with a
     credential, so none is stale. -->
<!-- 2026-10-24 (batch UX-scratchpad-save-flow A + UX-scratchpad-no-curl-copy): advanced 4f4d971..3b8fd33; 3b8fd33
     (UX-settings-*) carries its own docs. The uncommitted slices on top (Save as Endpoint dialog in the Scratchpad;
     cURL menu and shortcuts in the Scratchpad) carry their own README, user endpoints, backlog, priorities and
     features.md edits. No visual-guide screenshot shows the Scratchpad's Save as Endpoint or its URL bar with a URL
     typed, so none is stale; the cURL import screenshot still shows that dialog as it is. -->
<!-- 2026-10-24 (batch UX-settings-entry-hidden + UX-settings-save-feedback + UX-member-role-default): advanced
     0370c2a..4f4d971; 4f4d971 (VAR-OVERRIDE-ADD) carries its own docs. The uncommitted slices on top (Project Settings
     gear always on the selected project, Auth/Headers links to Project Settings; save toasts for Default Auth, Overview,
     project headers and the Variables panel's Base URL, Add header button; no default role on Add member) carry their
     own user project-management, user endpoints, visual-guide prose and features.md edits; seven visual-guide
     screenshots logged in docs/stale-screenshots.md. README's Feature Guide names none of these controls. -->
<!-- 2026-10-24 (VAR-OVERRIDE-ADD): advanced 3583d26..0370c2a; 0370c2a carries its own docs. The uncommitted slice on
     top (Override a shared variable button, Use my own value / Overridden by you row buttons) carries its own README,
     user/technical project-management, visual-guide caption, backlog, priorities, features.md and feedback.md edits;
     seven visual-guide screenshots logged in docs/stale-screenshots.md. -->
<!-- 2026-10-22 (batch HIST-MASK A + UX-variable-empty-resolves-green): advanced e03cf2c..3583d26; 95a683a and 3583d26
     are audit/backlog/priorities docs only. The uncommitted slices on top (History and Save as Example mask response
     credentials; amber empty-variable chip and post-Send note) carry their own README, user/technical history,
     user/technical endpoints, user scenario-suite, backlog, priorities and features.md edits. No visual-guide screenshot shows a stored
     response body with a token, a History response header or an empty-variable chip, so none is stale. -->
<!-- 2026-10-22 (/ux-audit fix): advanced 887ce4f..e03cf2c. 8643ff5 carries its own docs (note below); 698c192 is
     test-only; 3b2fcc1, 289f677 and 0e2da77 change the workflow and audit docs, nothing user-facing. 61fe817
     (masked secret values in the {{variable}} popover, suggestions and extract list), ba8f98a (endpoint Move to…) and
     e03cf2c (Login Token Automation summary, Refresh toast, Extractions pointer) carry their own README, handbook and
     features.md edits. No visual-guide screenshot shows the chip popover's value line, an endpoint menu or the
     Login Token Automation heading closely enough to be stale. -->
<!-- 2026-10-22 (UX-examples-text-headers): the slice after 887ce4f (endpoint_examples.response_headers and
     response_body_text; Save as Example, the New/Edit Example form, the Postman import and export keep a response's
     headers and a body that isn't JSON; the import's What changes report drops the two "dropped" lines and adds a
     repeated example response header) carries its own README, user/technical endpoints, user project-management and
     backlog edits. No visual-guide screenshot shows the Example form or an example's response preview, so none is stale. -->
<!-- 2026-10-19 (Phase 8 F24a): advanced c688bd3..2de3362 — 2de3362 (WF-ANY-01) carries its own Docs: line. The F24a
     slice after it (two layers: no import writes the team layer after create in a project with an integration; name,
     description and folder on every import; the Import dialog hides Override my edits for such a project) carries
     its own README, project-management user/technical, docs/source-sync.md, sender guide, ADR 038, phase-8 and backlog
     edits. The Import dialog's Override checkbox only disappears for a project with an integration, and the badge
     popover's copy changes only for one; no visual-guide screenshot shows either for a synced project, so none is
     stale. Interim gaps F24b/F24c close: after create a managed import never writes `body`, so a request field the
     contract adds shows in the Form only once the saved body is empty (F24c's Run-view merge — CLOSED by F24c,
     2026-10-20); and a re-import that only reverts a hand rename reads "Nothing to change" in the Import dialog
     (F24b locks the rename — CLOSED by F24b). -->
<!-- 2026-10-21 (UX-sync-no-examples): the slice after 19db0d1 (endpoint_examples.generated; every import into a project
     with an integration writes the "From contract" examples, plus a 422 one with required request fields; the Examples
     tab lists them first, tagged Generated, with no Edit or Delete while source-managed) carries its own README,
     user/technical endpoints, docs/source-sync.md, sender guide, ADR 038 and backlog edits. No visual-guide screenshot
     shows the Examples tab of a synced endpoint, so none is stale. -->
<!-- 2026-10-21 (UX-run-query-params-no-metadata): the slice after 10aecd0 (endpoints.query_param_docs from every import;
     the Params tab shows each query param's type, required tag, description and placeholder, and an enum param picks
     from EnumValueInput with the off-list note) carries its own README, user/technical endpoints, docs/source-sync.md,
     sender guide and backlog edits. No visual-guide screenshot shows the Params tab of an imported endpoint with
     documented params, so none is stale. -->
<!-- 2026-10-21 (UX-sync-enum-labels): the slice after 84b75d5 (an OpenAPI import reads x-enum-descriptions /
     x-enum-varnames / x-enumNames into fields.enum_labels; Contract, the Form's enum select and the off-list note show
     `Paid (2)`) carries its own README, user/technical endpoints, docs/source-sync.md, sender guide and backlog edits.
     No visual-guide screenshot shows a labelled enum (labels appear only once a sender sends them), so none is stale. -->
<!-- 2026-10-21 (UX-workflow-login-automation-ignored + UX-workflow-postman-runner-parity skip/export): the slice after
     30f6e89 (a run logs in once with Login Token Automation in its pre-flight, Refresh token after an all-401 step;
     Skip in runs per step; Export JSON / Export JUnit on an expanded History run, both masked) carries its own README,
     user/technical scenario-suite, user/technical project-management and backlog edits. Stale images 04, 05, 06, 11
     and 17 of visual-guide-workflows are logged in docs/stale-screenshots.md. -->
<!-- 2026-10-21 (UX-workflow-failed-step-no-response + UX-workflow-secrets-in-run-history): the slice after 1174db9
     (thread chips open the step's request line, failed rules and response body; run credentials masked live with a
     reveal and saved [redacted] in History) carries its own README, user/technical scenario-suite, visual-guide
     captions and backlog edits. Stale images 09, 12 and 17 of visual-guide-workflows are logged in
     docs/stale-screenshots.md. -->
<!-- 2026-10-21 (UX-postman-env-import, hosts / UX-postman-env-base-url): the slice after ecc9c24 (an environment's
     baseUrl becomes its apiHost; the Base URL follows the host variable the environment files set; an existing
     project's only while empty) carries its own README, endpoints and project-management user guides, ADR 032
     amendment §9 and backlog edits. No visual-guide screenshot shows it. -->
<!-- 2026-10-21 (UX-postman-env-import, secrets): the slice after 8c4dd2e (a Postman secret value becomes the
     importer's per-environment override; the environment declares the key with no value) carries its own README,
     endpoints user guide, ADR 032 amendment §8 and backlog edits. No visual-guide screenshot shows it. -->
<!-- 2026-10-21 (UX-postman-env-import, environments and globals): the slice after 4907755 (any number of Postman
     environment files, alone or with a collection, matched by name and filled; a globals file to Global variables; a
     new project keeps only the files' environments; the first one selected) carries its own README, endpoints user
     guide, visual-guide caption, docs/rules/frontend.md, ADR 032 amendment and backlog edits. No visual-guide screenshot
     shows the Postman import dialog's environment list or done screen; image 08 of visual-guide-endpoints-and-contract (the import
     menu's description, which now names environment and globals files) is logged in docs/stale-screenshots.md. -->
<!-- 2026-10-21 (UX-sync-no-base-url): the slice after a8c7ae8 (a push with an environment and source.app_url sets an
     empty Base URL to {{apiHost}} and fills that environment's apiHost once; a personal push fills only local) carries
     its own README, user and technical project-management, docs/source-sync.md §10.4, sender guide and backlog edits.
     No visual-guide screenshot shows a synced project's Base URL or environment variables, so none is stale. -->
<!-- 2026-10-21 (UX-run-body-no-field-hints + ENUM-INPUT): the slice after 0248d07 (Form rows show the field's
     description, example/default placeholder, type and required on nested rows; an enum field picks from a select
     with Variable or custom value… and an amber off-list note) carries its own README, user and technical endpoints
     and backlog edits. No visual-guide screenshot shows the Run view's Form rows of an endpoint whose request schema
     has descriptions, examples or enum fields, so none is stale. -->
<!-- 2026-10-20 (Phase 8 F24-RUN): the slice after 38e8f79 (the Run view's method, path and query keys of a
     source-managed endpoint are sent but never saved, with a "Not saved: managed by sync" hint; a clean tab reopens
     from the endpoint; the bulk Remove a string tool skips managed endpoints and counts them) carries its own README,
     user endpoints/project-management, technical project-management, ADR 038, phase-8 (F24 ticked) and backlog
     edits. No visual-guide screenshot shows a synced endpoint's Run view or the bulk tool in a synced project (its
     "skipped" sentence shows only there), so none is stale. -->
<!-- 2026-10-20 (Phase 8 F24c): the slice after 3391f86 (endpoints.notes/field_notes, create seeds only examples and
     defaults in a project with an integration, the Run view's Form merges the contract's samples, Team notes in the
     summary card and the Edit dialog, field notes under body/query/header rows) carries its own README, user
     endpoints/project-management, technical project-management, docs/source-sync.md, sender guide, ADR 038,
     phase-8 and backlog edits. F24a's body gap is closed: a field the contract adds shows in the Form as a sample
     whatever the saved body holds. No visual-guide screenshot shows a synced endpoint's Run view or Edit dialog,
     so none is stale. -->
<!-- 2026-10-20 (Phase 8 F24b): the slice after 4bf9868 (UI locks: Contract view, imported Resources and the Edit
     dialog read-only except auth, same-folder reorder only, Delete explains instead of deleting) carries its own
     README, user endpoints/folders/project-management, technical project-management, ADR 038 and phase-8 edits.
     F24a's rename gap is closed in the UI: a hand rename is no longer possible there, so a re-import has none to
     revert (a rename made through the API is still put back silently, as ADR 038 §2 accepts). No visual-guide
     screenshot shows a synced project's sidebar, Edit dialog or Contract view, so none is stale. -->
<!-- 2026-10-19 (WF-ANY-01): advanced 9215cad..c688bd3 — 28b3a3a (safety-net floor) and c688bd3 (ADR 038 decision,
     sender guide; docs only) carry their own Docs: lines. The WF-ANY-01 slice after it (non-editors' write-backs go to
     their own overrides; `· personal` scope and run marks) carries its own README, scenario-suite and
     project-management edits; no visual-guide screenshot shows a non-editor's extract rule or run, so none is stale. -->
<!-- 2026-10-19 (user answers: safety net, ADR 038 decision, sender doc): advanced 6528339..9215cad — 9215cad (S4–S6)
     carries its own Docs: line. The safety-net slice after it (floor 5→10) carries its own README, project-management
     user/technical, docs/source-sync.md §4, ADR 037 and backlog edits; the threshold isn't visible in any visual-guide
     screenshot, so none is stale. -->
<!-- 2026-10-18 (UX audit S4–S6): advanced 39704b7..6528339 — 6528339 (S1–S3) carries its own README and
     scenario-suite edits. The slices after it (resolved chips green-800/-400, the `{{` field as a combobox, Workflow
     actions for every member) carry their own README, endpoints, scenario-suite and project-management technical
     edits; the darker resolved chip is logged for four images in docs/stale-screenshots.md. -->
<!-- 2026-10-18 (UX audit S1–S3): advanced 8696301..39704b7 — 39704b7 (F23) carries its own Docs: line. The slices
     after it (keyboard reorder of Workflow steps, Headers/Body stacking in a narrow step card, Ctrl/Cmd+Shift+R
     targets the open Workflow tab) carry their own README and scenario-suite edits. The 24px grip button shifts the
     step header in visual-guide-workflows.md images 04, 05, 06 and 11, logged in docs/stale-screenshots.md; the
     stacking applies only below a 672px step card, which no screenshot shows. -->
<!-- 2026-10-18 (Phase 8 F23): advanced 669c12c..8696301 — 8696301 (F22) carries its own Docs: line. The F23 slice
     after it (local environments expire 24 hours after their last push: last_pushed_at, hourly
     environments:prune-local, expires_at note in the Variables panel, schedule:run in DEPLOYMENT.md) carries its own
     README, project-management user/technical, docs/source-sync.md §4, DEPLOYMENT.md and phase-8 edits; no
     visual-guide screenshot shows a local environment, so none is stale. -->
<!-- 2026-10-18 (Phase 8 F22): advanced 026d236..669c12c — 669c12c (F21) carries its own Docs: line. The F22 slice
     after it (sync deletes for real: delete path, Workflow detach note and marker, Login automation warning, 409
     safety net, contract-removal confirm with counts) carries its own README, project-management user/technical,
     scenario-suite, docs/source-sync.md §4 and phase-8 edits; no visual-guide screenshot shows the Integrations tab,
     a Removed-from-source badge, a detached step or a deleted login endpoint, so none is stale. -->
<!-- 2026-10-18 (Phase 8 F21): advanced 76e9e36..026d236 — 026d236 (F19 + F20) carries its own Docs: line. The F21
     slice after it (private local environments, run environment and runner, per-environment flakiness, private-to
     step label) carries its own README, project-management user/technical, scenario-suite, docs/source-sync.md §4
     and phase-8 edits; no visual-guide screenshot shows the environment dropdown's lock, a History row's labels or
     a private step, so none is stale. -->
<!-- 2026-10-17 (Phase 8 F19 + F20): advanced a2aa26d..76e9e36 — 76e9e36 (F18) carries its own Docs: line. The F19/F20
     slices after it (personal sync codes: API and Integrations tab card) carry their own README, project-management
     user/technical, docs/rules/architecture.md, docs/source-sync.md §4 and phase-8 edits; no screenshot shows the
     Integrations tab. -->
<!-- 2026-10-17 (Phase 8 F18): advanced 4df093e..a2aa26d — every commit in the range (30b3170, 9c689d2, aa88528,
     db85035, 0366e1a, 5636129, 2390eb5, 7c8a2fd, 676d2c3, 5313e1f, 344e1de, 918b19f, 6be7441, 215239b, a2aa26d)
     carries its own Docs: line. The F18 slice after a2aa26d (selected environment per account) carries its own README,
     project-management user/technical, visual-guide-project-management, docs/rules/architecture.md and
     docs/source-sync.md edits. -->
<!-- 2026-10-16 (VAR-01): advanced e92fbd0..4df093e — 4df093e (WF-06) carries its own Docs: line. The VAR-01 slices
     after it (per-environment personal overrides; the chip field saves them) carry their own README, project-management
     user/technical, scenario-suite, visual-guide-project-management, docs/rules/frontend.md and frontend/CLAUDE.md
     edits, ADR 036 (ADR 024 marked amended) and three stale-screenshot rows. -->
<!-- 2026-10-16 (WF-06): advanced 4c5ddbf..e92fbd0 — e92fbd0 (Search everywhere) carries its own Docs: line. The
     WF-06 slice after it (workflow-scoped extract variables, select-or-type name) carries its own README,
     scenario-suite user/technical, visual-guide-workflows edits, ADR 035 and two stale-screenshot rows. -->
<!-- 2026-10-15 (batch 7: SEARCH-01 + UX-shortcut-search-scope): advanced fc45a1f..4c5ddbf — 4c5ddbf carries its
     own Docs: line. The Search everywhere slice after it (Shift twice, one ranked list incl. variables, Send/Run/
     Switch environment commands, recents) carries its own README, endpoints and visual-guide-endpoints edits; no
     screenshot shows the palette or the shortcuts dialog. -->
<!-- 2026-10-15 (batch 6: UX-sidebar-resources-unfiltered, UX-sidebar-project-delete-blast-radius): advanced
     616ef36..fc45a1f — a50dce5 and fc45a1f carry their own Docs: lines. The slices after it carry their own README,
     endpoints and project-management edits (filter narrows Resources, collapsed above 20; project delete dialog with
     counts) and one stale-screenshot row. -->
<!-- 2026-10-15 (batch 5: UX-a11y-tab-close-focus-lost, UX-a11y-overflow-row-close-nested, UX-request-response-split):
     advanced 8aebc5c..616ef36 — 616ef36 carries its own Docs: line. The slices after it carry their own edits: the
     endpoints user-guide line on the 40/60 split and four stale-screenshot rows; the tab-close focus and overflow-row
     structure changes have no user-facing doc claim. -->
<!-- 2026-10-15 (UX-env-prod-send-unguarded): advanced 19b945e..8aebc5c — 8aebc5c (WF-04/WF-05) carries its own
     Docs: line. The production-confirmation slice after it (write Send / every Workflow Run on a PROD-tagged
     environment asks once per login) carries its own README, endpoints, project-management and scenario-suite edits. -->
<!-- 2026-10-15 (WF-04/WF-05/UX-workflow-run-intent-hidden): advanced fbf01a1..19b945e — 19b945e (WF-02/WF-03) carries
     its own Docs: line. The slices after it (History compare hint; "Each thread must…"/"Whole batch must…" rule names,
     the Run view's description and per-step rule summary, the unguarded-race warning) carry their own README,
     scenario-suite and visual-guide-workflows edits, plus five stale-screenshot rows. -->
<!-- 2026-10-15 (WF-02/WF-03): advanced 621dece..fbf01a1 — 8fcd9e5, 2adae70, 2fa4747 and fbf01a1 each carry
     their own Docs: line. The WF-02/WF-03 slice after it (tree arrows no longer submit the Workflow form; list items
     unnumbered everywhere) carries its own README, endpoints, scenario-suite and history user-guide edits. -->
<!-- 2026-10-13 (J1b): advanced e431945..621dece — 621dece carries its own Docs: line (README, endpoints user-guide,
     ADR 032 amendment). The J1b slice after it (collection variables go to every environment; export writes environment
     variable names) carries its own README, endpoints and project-management user-guide and ADR 032 edits. -->

<!-- 2026-09-24: synced b909375..b82df58 — cfa257f (Scratchpad entry point, cascade-delete
     warning, DTO help), ce5ba3c (macOS signing), plus visual-guide-history §9 (stale since 9b80f62).
     Known stale screenshots deferred (incidental to their guide, no false claim in text):
     getting-started/19-jordan-workspace-landed.png, folders/01-workspace-full.png,
     admin/02-non-admin-redirect-toast.png — pre-date the quick-request action and the rebrand. -->
<!-- 2026-09-24: the deferred screenshots above are resolved — getting-started, folders and admin
     visual guides fully recaptured; admin §2's hard-reload toast "quirk" (fixed in e14e7b9)
     corrected, plus caption/text corrections in folders §2 §6 §7 §8 §13 and admin §4. No code commits
     reviewed, so last_synced_commit not advanced. -->
<!-- 2026-09-25 (Phase 6 closeout): advanced b82df58..58cc5e8. Every code commit in the range
     (091d695, b3f8170, 5f73802, 12705d0, a66e9b7, 1f79b89, 01b9f73, 4e6f13c, b3a3f5e, 57d4d7f,
     9d02910, 725dcf8) carries its own Docs: line; the screenshots two of them deferred were
     recaptured in ffa9a4e and docs/stale-screenshots.md is empty. The rest are docs/workflow-only. -->
<!-- 2026-09-25 (Phase 7 A2): advanced 58cc5e8..fc38f3d — eff4617, 1575e1a and fc38f3d each carry
     their own Docs: line. The A2 dialog-focus slice changes no documented behavior (no guide
     describes focus placement); its record lives in docs/phase-7.md § A2 Keyboard Walk. -->
<!-- 2026-09-25 (Phase 7 A3): advanced fc38f3d..dade9e9 — 372fe46, 072208a and dade9e9 each carry
     their own Docs: line; 372fe46/072208a change no documented behavior (focus placement only).
     The A3 Example-form slice after dade9e9 carries its own README/handbook edits. -->
<!-- 2026-09-25 (Phase 7 A4): advanced dade9e9..613046e — 613046e carries its own README/handbook
     edits. The A4 drop-band fix after it changes no documented behavior: the folders visual guide
     already says the band follows the pointer and the drop lands where the preview shows. -->
<!-- 2026-09-26 (Phase 7 B1/B2): advanced 613046e..560f6c0 — 49eff0f (A4 drop-band fix, no documented
     behavior change, see the A4 note above) and 560f6c0 (ADR 025, docs-only). The B2 slice after
     560f6c0 carries its own handbook/rules edits. -->
<!-- 2026-09-26 (Phase 7 B3): advanced 560f6c0..ad88adf — ad88adf (B2) carries its own Docs: line. The B3
     slice after it carries its own README/handbook edits and logs the Members-tab screenshots it made stale. -->
<!-- 2026-09-26 (Phase 7 D1): advanced ad88adf..45f9703 — 8e1f280 (B3) carries its own README/handbook
     edits; 45f9703 recaptured the Members-tab screenshots and emptied docs/stale-screenshots.md. The
     v1.2.0 changelog page covers the whole v1.1.16..v1.2.0 range. -->
<!-- 2026-09-26 (Phase 7 closeout): advanced 45f9703..befb93b. 31427d9 (environment-pick rollback fix) carries
     "Docs: none — no doc describes the rollback"; the v1.2.0 changelog lists it. dc8535f is the changelog,
     befb93b the version bump. -->
<!-- 2026-09-26 (Phase 8 B1): advanced befb93b..6a06f55 — 15c41aa (Phase 8 opening) and 6a06f55 (A1 invite email)
     each carry their own Docs: line. The B1 export slice after 6a06f55 carries its own README/handbook edits. -->
<!-- 2026-09-26 (Phase 8 C2, 2/3): advanced 6a06f55..d4ab97b — 61a55f5 (B1 export) carries its own README/handbook
     edits; e5481b4/55b60a3 are ADR 026 docs; d4ab97b (oauth2 type + history kind, backend only) has no
     user-visible effect. The C2 frontend slice after d4ab97b carries its own README/handbook edits. -->
<!-- 2026-09-26 (Phase 8 C2, 3/3): advanced d4ab97b..12b883a — 12b883a carries its own README/handbook edits.
     The C2 Workflow/Postman slice after 12b883a carries its own; it also corrects the endpoints visual guide's
     import-auth text (stale since 61a55f5) and logs its 09-import-preview screenshot as stale. -->
<!-- 2026-09-26 (Phase 8 C3, 1/2): advanced 12b883a..7e9cbfc — 7e9cbfc (C2 Workflow/Postman) carries its own README/handbook
     edits. The C3 Authorization Code slice after it carries its own README/handbook edits. -->
<!-- 2026-09-26 (Phase 8 C3, 2/2): advanced 7e9cbfc..fe00240 — fe00240 (Authorization Code sign-in) carries its own
     README/handbook edits. The C3 Postman slice after it carries its own. -->
<!-- 2026-09-30 (Phase 8 F4): advanced fe00240..efee4a9 — every commit in the range (9a0a83c, 356bac6, 346b1c4, 0012c9a,
     7613776, bbf172d, bf369ef, d39b6e2, 721d74f, 5cf751b, 800e35c, efee4a9) carries its own Docs: line. 800e35c's deferred
     "push history" wording was fixed in efee4a9. The F4 push slice after efee4a9 carries its own README/handbook edits. -->
<!-- 2026-09-30 (Phase 8 F5): advanced efee4a9..3a100a8 — 3a100a8 (F4) carries its own README/handbook edits. The F5 commit after it carries its own README/handbook/ADR edits. -->
<!-- 2026-09-30 (Phase 8 F6): advanced 3a100a8..ba368ca — ba368ca (F5) carries its own README/handbook/ADR edits. The F6 slices after it carry their own. -->
<!-- 2026-10-04 (Phase 8 F14): advanced ba368ca..3435302 — every commit in the range (7bd291b, 251a968, 2457630, a3f0758,
     9f4f9d2, 66c23d1, 4c422dd, b972f07, e6dd35f, 6b93ef1, 2a951ab, 0dcd5d8, aa8351e, 3435302) carries its own Docs: line.
     The F14 commit after 3435302 carries the final Source Sync README/handbook pass. -->
<!-- 2026-10-11 (Phase 8 E1): advanced 3435302..161bcb0 — all 71 commits in the range carry their own Docs: line
     (checked with `git log --format='%h %s%n%b' 3435302..HEAD | grep -E '^[0-9a-f]{7} |^Docs:'`; c797fbe's is
     "none — version bump only"). The E1 changelog commit adds the v1.2.1 and v1.3.0 changelog pages;
     the version bump follows in its own commit. -->
<!-- 2026-10-11 (Phase 8 E1): advanced 161bcb0..7c23817 — 32b7295 (changelogs) and 7c23817 (version bump) carry their own
     Docs: lines. The unsaved-auth Send fix after 7c23817 carries its own changelog/user-guide edits. -->
<!-- 2026-10-11 (Phase 8 closeout): advanced 7c23817..3ab6293 — 3ab6293 (unsaved-auth Send fix) carries its own Docs: line
     (v1.3.0 changelog, endpoints user guide). The closeout commit after it is docs/phase-8.md only. -->
<!-- 2026-10-13 (J1): advanced 3ab6293..e431945 — every non-merge commit in the range carries its own Docs: line
     (55dde35 and 8971237 are merges whose changes come in with their branch commits; 0543664 is a CI/deploy-only
     squash that updates DEPLOYMENT.md itself, outside the Feature Guide and handbook). The J1 slice after
     e431945 (Postman import adds undeclared {{placeholders}} as empty environment variables) carries its own README,
     endpoints user-guide and ADR 032 amendment edits. -->
<!-- 2026-10-21 (UX-import-silent-changes + UX-import-multipart-binary-methods B): the slice after f5afff0 (the Postman
     import's What changes / What changed report; form-data imports as x-www-form-urlencoded without file fields)
     carries its own README, user-guide endpoints, visual-guide caption, stale-screenshots and backlog edits. No
     technical-handbook page describes the Postman importer's warnings, so none changes. -->
<!-- 2026-10-22 (UX-import-token-script): advanced f5afff0..63315d7 — 63315d7 (UX-import-silent-changes) carries its own
     Docs: line. The slice after it (a request's test-script line that saves a response value imports as a saved
     Extractions rule) carries its own README, user endpoints, ADR 034 amendment and backlog edits. The What changes
     box's new Changed line appears only for a collection with such a script; visual-guide image 09/11 is already
     logged stale, so no new entry. -->
<!-- 2026-10-22 (UX-export-roundtrip): advanced 63315d7..c5a79ab — c5a79ab (UX-import-token-script) carries its own
     Docs: line. The slice after it (the Postman export adds one environment file per shared environment, credential
     opt-in, shared values as collection values, imported form-data back out as formdata; the import gives a new
     project the collection description) carries its own README, user project-management and endpoints, ADR 032
     amendment, phase-8 B1 note, backlog and stale-screenshots edits. Visual-guide image 05 of project-management
     shows the old Export section and is logged stale. The technical rule page docs/rules/frontend.md "Postman Export"
     gains the environment-file and value/formdata bullets; no docs/handbook/technical page covers the export. -->
<!-- 2026-11-01 (UX-row-actions-hover-only): the open endpoint's row always shows **…** without hovering,
     endpoint **…** and right-click menus gain **Rename**, and double-clicking the name renames in place; synced
     endpoints stay locked. The slice carries its own README (Feature Guide), user-guide folders.md,
     features.md, feedback.md, priorities.md and backlog.md edits. The only visual-guide image showing endpoint row
     actions (images/endpoints-and-contract/06-endpoint-row-actions.png) is logged stale in docs/stale-screenshots.md. -->
<!-- 2026-12-02 (SAKUGA-FX-2 slice 5, worker): NOT advanced. Wrote the README (Search everywhere bullet), features.md and plan-status
     lines for the tab and Search everywhere effects. No screenshot changes. -->
<!-- 2026-12-02 (SAKUGA-FX-2 slice 6, worker): NOT advanced. Wrote the README (folders bullet), user-guide folders.md and
     auth-accounts.md, features.md and plan-status lines for the sidebar tree effects. No screenshot changes. -->
<!-- 2026-12-02 (SAKUGA-FX-2 slice 7, worker): NOT advanced. Wrote the README (URL bar bullet), user-guide endpoints.md and
     auth-accounts.md, features.md and plan-status lines for the typing, focus, variable and copy effects. No screenshot changes. -->
<!-- 2026-12-02 (SAKUGA-FX-2 slice 8, worker): NOT advanced. Wrote the README (typing paragraph), user-guide endpoints.md and
     auth-accounts.md, features.md and plan-status lines for the request editor and control effects. No screenshot changes. -->
<!-- 2026-12-02 (SAKUGA-FX-2 slice 9a, worker): NOT advanced. Wrote the README and user-guide auth-accounts.md paragraph, features.md and plan-status lines for the top bar, dialog, sign-in and sign-out effects. No screenshot changes. -->
<!-- 2026-12-17 (night run docs writer): NOT advanced (the older range was not rechecked). Synced 53b3f72a, 4816c207 and
     37d0544e: README (sign-in bullet), user-guide scenario-suite.md, auth-accounts.md, project-management.md and admin.md,
     technical scenario-suite.md, features.md, backlog.md and the promotions list. Stale-screenshots row for
     images/admin/15-verified-badge-sidebar.png updated. -->
