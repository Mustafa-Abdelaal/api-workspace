# UX-sync-folder-fragmentation — no folder for a tag with one endpoint
Planned against: 62d7295
Touches: backend/app/Services/SourceSync/FolderCollapse.php, backend/app/Services/SourceSync/OpenApiMapper.php, backend/app/Services/OpenApiImportService.php, backend/app/Services/SyncDeletionService.php, backend/tests/Unit/Services/SourceSync/OpenApiMapperTest.php, backend/tests/Feature/SyncDeletionTest.php, backend/tests/Feature/IntegrationSyncControllerTest.php, backend/tests/Feature/OpenApiImportControllerTest.php, README.md, docs/handbook/technical/project-management.md, docs/decisions/029-source-sync-placement-and-names.md, docs/backlog.md, docs/product/priorities.md, docs/product/features.md, docs/product/feedback.md
Depends on: none
Size: M    UI: yes (the sidebar shows fewer folders; no new screen or text)
Fit: 8 code files, 10 tasks, ~190 added code lines, biggest edited files `OpenApiMapper.php` (1112 lines, ~15 lines changed, mostly moved) and `IntegrationSyncControllerTest.php` (1734 lines, ~2 lines)

## Goal
Owner, 2026-10-26: "sync doesn't make a folder for a tag with only one endpoint" (18 of 39 synced folders held one endpoint). A push or file import now puts an endpoint whose folder would hold only that endpoint into the nearest parent folder that holds two or more (or the project root). A folder comes back as soon as the document puts two endpoints in it.

## Settled decisions (do not revisit)
- Unit = the OpenAPI document being imported. A folder path (scope segments such as Tenant / V1, then the tag segments) is kept only if the document puts at least 2 endpoints in it **or in any folder below it**. Otherwise the endpoint takes the longest prefix of its path that is kept (possibly `[]`, the project root). — owner decision A; counting the whole subtree means a parent never loses the folder that holds its children.
- Counting is per document, not across environments. Environments that disagree take turns placing a shared endpoint, as they already do for name and description (ADR 038). — keeps the mapper database-free.
- Folder placement stays source layer and is written as today (ADR 038 §2, managed project: every push; unmanaged: on override or when at the root). No new column, no new field, no API shape change.
- An endpoint moved out of an old folder leaves that folder behind. After the endpoint loop the importer removes the folders those rows came from if they are `generated`, hold no endpoint of any kind and have no subfolder, then their emptied generated parents — the same rule as `SyncDeletionService::deleteEmptyFolders` (ADR 037 §5). A hand-made folder (`generated = false`) is never deleted. — owner's backlog text: "removed as sync already does".
- A hand-made folder that happens to share a name with a collapsed tag is no longer used for that endpoint (the endpoint goes to the parent). Accepted.
- No on-screen text, no UI file changes.

## Out of scope
- Any frontend file, any migration, any Resource/DTO/route change, the wire contract, `x-postboy`.
- Option B (rendering single-endpoint folders inline). Not chosen.
- Counting endpoints already in the database, other environments' contracts, or local-only rows.

## Read first
- backend/app/Services/SourceSync/OpenApiMapper.php — `map()`, `endpoint()` (the `$folderPath` block), `splitScope()`, `humanizeTag()`.
- backend/app/Services/OpenApiImportService.php — the endpoint loop that calls `writeEndpoint`, the `deleteEndpoints` call after it, `folder()`, `isRelabelled()`.
- backend/app/Services/SyncDeletionService.php — private `deleteEmptyFolders`.
- backend/app/Services/SourceSync/SampleValue.php — style of a small final helper in this folder.
- docs/rules/backend.md, docs/rules/naming.md, docs/rules/testing.md, docs/decisions/029-source-sync-placement-and-names.md.

## Rules that matter here
- "Services own all DB access. All queries route through `BaseService::getQuery()`. Services never call `auth()`." — CLAUDE.md Rule 3
- "PHPUnit only (no Pest). Use `RefreshDatabase`. Never mock services. Never modify `tests/bootstrap.php`." — CLAUDE.md Rule 7
- "No speculative abstractions." (one small final class, no interface) — CLAUDE.md Rule 9
- "Additive contracts only." — CLAUDE.md Rule 10
- "No `eslint-disable` or `@phpstan-ignore` without a one-line reason on the same line; never weaken a test to get green." — CLAUDE.md Rule 12
- "User-facing docs stay in sync." — CLAUDE.md Rule 11
- Abbreviations keep their casing in names (DTO/API/URL) — docs/rules/naming.md

## Copy this
`backend/app/Services/SourceSync/SampleValue.php` for the helper's shape; `backend/tests/Feature/SyncDeletionTest.php` (push helper, `withGone()`, generated-folder assertions) for the feature tests; `backend/tests/Unit/Services/SourceSync/OpenApiMapperTest.php` `test_folders_come_from_the_scope_prefix_…` for the mapper tests.

## Steps
1. backend/app/Services/SourceSync/FolderCollapse.php (new) — `final class FolderCollapse` with `public static function paths(array $paths): array`: input a list of folder paths (each a `list<string>`), output the same list with each path shortened. Count, for every path and every prefix of it (length 1..n), how many input paths pass through that prefix (key a prefix by `implode("\0", prefix)`). Each output path is the longest prefix whose count is at least 2, or `[]`. Keep list order. Docblock with `@param list<list<string>>` / `@return list<list<string>>`. (done when: file exists and `php -l` passes via `docker compose exec -T app php -l app/Services/SourceSync/FolderCollapse.php`)
2. backend/app/Services/SourceSync/OpenApiMapper.php — move the `$folderPath` computation out of `endpoint()` into `private function folderPath(array $operation): array` (same body: `splitScope`, `explode('/', tag)`, `humanizeTag`, `limit`, filter empty). In `map()`, after `$this->keys = ...`, add `$folders = FolderCollapse::paths(array_map($this->folderPath(...), $operations));` and `foreach ($operations as $i => $operation) { $operations[$i]['folderPath'] = $folders[$i]; }`. In `endpoint()` use `$folderPath = $operation['folderPath'];` and add `folderPath: list<string>` to the two `@param`/`@return` operation array shapes in the docblocks (`operations()` returns it without the key: mark it optional `folderPath?:`). Touch nothing else. (done when: `docker compose exec -T app ./vendor/bin/phpstan analyse app/Services/SourceSync --memory-limit=1G` reports no new error; if the project's phpstan command differs, `scripts/verify.sh` is the check)
3. backend/app/Services/SyncDeletionService.php — make `deleteEmptyFolders` `public` (no other change) and extend its docblock with "also called by the importer for folders its moved endpoints left". (done when: `php -l` passes)
4. backend/app/Services/OpenApiImportService.php — before the endpoint loop create `$vacatedFolderIds = [];`. Where the loop has the existing `$row`, add `if ($row?->folder_id !== null) { $vacatedFolderIds[] = $row->folder_id; }` (record the folder BEFORE `writeEndpoint` runs). Right after the `deleteEndpoints(...)` call add `$this->syncDeletionService->deleteEmptyFolders($project->id, array_values(array_unique($vacatedFolderIds)));`. At most ~6 changed lines in this 820-line file. A dry run already rolls the transaction back, so nothing else is needed. (done when: `php -l` passes and step 8's tests pass)
5. backend/tests/Unit/Services/SourceSync/OpenApiMapperTest.php — in `test_folders_come_from_the_scope_prefix_…` change the expected list to the collapsed result, in order: `[], [], [], ['Tenant','V1'], [], ['Tenant','V1'], ['Tenant'], [], ['Tenant'], []` and add a one-line comment that single-endpoint folders collapse. Rename nothing. (done when: that test passes)
6. backend/tests/Unit/Services/SourceSync/OpenApiMapperTest.php — add tests: (a) two endpoints with the same tag keep the full humanized path (`['Tenant','V1','Not Production']` for both); (b) a tag with 1 endpoint beside a sibling tag with 1 endpoint under the same scope both land in the scope folder, and a lone endpoint in the whole document lands at `[]`; (c) a parent holding one endpoint plus a child folder holding two keeps both folders (counts include descendants). Each asserts `folderPath` of every endpoint. (done when: `docker compose exec -T app php artisan test --filter=OpenApiMapperTest` passes)
7. backend/tests/Feature/IntegrationSyncControllerTest.php and backend/tests/Feature/OpenApiImportControllerTest.php — the two "depth limit" failure tests (`test_a_failed_import_rolls_back_and_is_recorded`, `test_a_failed_import_into_a_new_project_leaves_no_project`) tag only `/api/health` with the deep tag, so it now collapses to the root and nothing fails. Give a second path the same deep tag (in the sync test `$paths['/{tenant}/api/v1/customers']['post']['tags']`) so two endpoints share it. In `OpenApiImportControllerTest` also fix `test_..._back_in_its_folder` style tests that relied on the default one-endpoint `Customers` tag (the test near "an import without override fills the docs in and still puts the endpoint back in its folder"): pass its own `$paths` with a second endpoint under the `Customers` tag instead of editing the shared `spec()` default. (done when: `--filter=OpenApiImportControllerTest` and `--filter=IntegrationSyncControllerTest` pass)
8. backend/tests/Feature/SyncDeletionTest.php — in `withGone()` also give `/api/kept` `'tags' => ['Gone']` so the `Gone` folder exists after the first push; fix any assertion that breaks (the second push now moves the kept endpoint to the root and deletes the empty generated `Gone` folder, which the existing `assertModelMissing($folder)` already expects). Then add tests: (a) a first push where a tag has 2 endpoints creates the folder; a second push keeps both endpoints but gives one of them a different tag, so the first tag now has one: the remaining endpoint moves to the parent/root and the generated folder no longer exists; (b) same, but the folder is hand-made (`Folder::factory()`, `generated` false, same name) — it still exists afterwards and the endpoint left it; (c) a tag that goes from 1 to 2 endpoints in a later push gets its folder created and both endpoints inside it. Assert `folder_id` values and `Folder` row existence, not only status codes. (done when: `--filter=SyncDeletionTest` passes)
9. Docs (no tests): README.md Integrations bullet — after "followed by `tags[0]` (`/` nests)" add that a folder is made only when the document puts two or more endpoints in it or below it, otherwise they sit in the parent folder or the project root; docs/handbook/technical/project-management.md — one sentence in the importer paragraph (mapper `FolderCollapse`, importer removes generated folders its moves emptied); docs/decisions/029-source-sync-placement-and-names.md — an "Amended 2026-11-12 (UX-sync-folder-fragmentation)" note under §1. (done when: the three files mention the rule)
10. Docs (product): docs/backlog.md tick UX-sync-folder-fragmentation as `[x] … SHIPPED <date>` in both places; docs/product/priorities.md row 18 → SHIPPED; docs/product/features.md one bullet under the sync items; docs/product/feedback.md outcome on the 2026-10-26 row ("ships with the Source Sync folder work" → shipped). (done when: `grep -n SHIPPED docs/product/priorities.md` shows row 18)

## Tests
- OpenApiMapperTest: the collapsed expected list; two endpoints keep the full path; siblings collapse into the scope folder / lone endpoint to root; descendants count toward the parent.
- SyncDeletionTest: tag drops from 2 to 1 → endpoint in parent, generated folder deleted; hand-made same-named folder survives; tag grows 1 → 2 → folder created with both inside.
- IntegrationSyncControllerTest / OpenApiImportControllerTest: failure tests still fail with the depth limit; the existing folder assertions still hold.
Run one file: `docker compose exec -T app php artisan test --filter=<Class>` · all related: `scripts/verify.sh`

## On-screen text
none — no UI change beyond fewer folders.

## Traps
- `endpoint()` and `operations()` docblocks describe the operation array shape; PHPStan (Larastan) fails if `folderPath` is missing from the shape `endpoint()` reads. Mark it optional where `operations()` returns.
- `IntegrationSyncControllerTest` fixture has two `Pos/Customers` endpoints (GET + POST), so its folder assertions (`Tenant > V1 > Pos > Customers`) must still pass untouched. If one of them fails, STOP and report BLOCKED rather than editing its assertions.
- Other tests may build a one-endpoint-per-tag document and now see the endpoint at the root. Fix a test only by giving it a second endpoint under the same tag, never by changing what it asserts. If more than 6 existing tests besides those named above fail, stop and report BLOCKED with the list.
- Record the old `folder_id` before `writeEndpoint` runs (the model is updated in place).
- Do not delete folders by name or call `Folder::delete` from the importer; only `deleteEmptyFolders` (it checks `generated`, endpoints and children).
- Do not touch the frontend, `ImportPlan::contract()` or the contract hash: folders are not part of the contract hash.

## Acceptance
Owner or editor in a project with an integration: push a document in which tag `Cash Register Transactions` has one endpoint and tag `Customers` has two. Sidebar: `Customers` is a folder with two endpoints; the single endpoint sits in the parent folder (or the project root), no `Cash Register Transactions` folder. Push again with a second endpoint under the single tag: the folder appears and holds both. Push again with one dropped: the folder disappears, a hand-made folder with the same name stays. Empty project / first push with one endpoint: it is at the root. A failing push (deeper than the folder limit) still fails with the same message and leaves nothing behind. No new text anywhere.

## Docs to update
- README.md, docs/handbook/technical/project-management.md, docs/decisions/029-source-sync-placement-and-names.md (step 9); docs/backlog.md, docs/product/priorities.md, docs/product/features.md, docs/product/feedback.md (step 10). User-guide folders page needs nothing (no UI behavior change).

## Commit
Keep single-endpoint tags out of synced folders

The OpenAPI importer now files an endpoint in the nearest folder that holds two or more endpoints (or the project root) instead of making a folder for a tag with one. Generated folders that a move leaves empty are removed; hand-made folders never are.

Verification: verify.sh ✓ (Pint, Larastan, PHPUnit related); live UI: pending; review: pending; product: pending
Decisions:
- Count per imported document, subtree-inclusive; environments that disagree take turns placing a shared endpoint
- A same-named hand-made folder is no longer reused for a collapsed tag
Docs: README.md, docs/handbook/technical/project-management.md, docs/decisions/029-source-sync-placement-and-names.md, docs/backlog.md, docs/product/priorities.md, docs/product/features.md, docs/product/feedback.md

Agent: opencode

## Produces
`App\Services\SourceSync\FolderCollapse::paths()`; `SyncDeletionService::deleteEmptyFolders` is now public.
