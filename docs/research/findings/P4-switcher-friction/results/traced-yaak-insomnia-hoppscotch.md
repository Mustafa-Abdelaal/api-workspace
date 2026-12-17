# Yaak, Insomnia and Hoppscotch on the P4 fixture: traced in source, not run

These three importers were **read, not executed**: running their code in the scratch box was not
allowed, so each row below comes from following the fixture through the importer's source at a
pinned commit. Treat every row as *verified in source, not observed in the app*. Apidog is closed
source and is covered only from its docs in the findings file.

| Tool | Repo and commit read (2026-12-17) | Importer file |
|---|---|---|
| Yaak | mountain-loop/yaak `68523ad` (2026-12-15) | `plugins/importer-postman/src/index.ts`, `plugins/auth-oauth2/src/index.ts` |
| Insomnia | Kong/insomnia `eeaded6` (2026-12-17) | `packages/insomnia/src/main/importers/importers/postman.ts`, `src/common/import.ts` |
| Hoppscotch | hoppscotch/hoppscotch `f690151` (2026-11-27) | `packages/hoppscotch-common/src/helpers/import-export/import/postman.ts` |

## What each one does with the fixture's hard cases

| Fixture case | Yaak | Insomnia | Hoppscotch |
|---|---|---|---|
| Collection and folder pre-request and test scripts | Dropped; the docs page says scripts aren't imported, the import screen says nothing | Kept as text with `pm.` renamed to `insomnia.`; nothing else translated | Dropped unless the experimental script import is switched on; then kept as written |
| Token-saving test script on Login | Dropped | Kept, renamed only | Dropped (or verbatim, as above) |
| Saved examples | Dropped (docs) | Kept | Kept |
| Digest auth | Mapped | Mapped | Falls to the default branch, `inherit` (`postman.ts:383`), so the request sends the collection's Bearer token |
| OAuth2 client credentials, credentials in Basic header | Plugin default for client credentials is "in body" (`auth-oauth2/src/index.ts:459-461`), so the header choice is likely lost | `credentialsInBody` is derived from `addTokenTo` (`postman.ts:1049`), a different setting, so it can come out wrong | Grant type is always written as Authorization Code (`postman.ts:366`) |
| Form-data file row | Kept as a file row | Kept as a file row (`postman.ts:533`) | Becomes an empty text row (`isFile: false`, `postman.ts:408`) |
| Binary body | Not traced in detail | Dropped silently (no `file` body branch) | Dropped (`// TODO: File`, `postman.ts:501`) |
| GraphQL body | Kept | Kept (`postman.ts:502`) | Becomes a plain JSON POST |
| A raw JSON body containing `}}` | Kept | Kept | A helper rewrites `{{`→`<<` and `}}`→`>>` (`postman.ts:68`); applied to bodies, a minified `{"a":{"b":1}}` loses its closing braces |
| Disabled collection variable | Imported as active | Imported as active | Not traced |
| Secret-typed environment values | Plain text, not marked | Plain text, not marked | Marked secret |
| Request descriptions | Kept (`index.ts:173`) | Kept (`postman.ts:269`) | Not traced |
| A report of what was dropped | None (the import result has no warnings list) | None; an error shows only the first message | An Import Summary with counts and "N scripts found", which counts request-level scripts only |

## How to re-check a row

Open the named file at the named commit and follow the fixture field through it, or import
`fixtures/orders.postman_collection.json` into the real app and score it with `fixtures/CHECKLIST.md`.
The second is the stronger check and was not done here.
