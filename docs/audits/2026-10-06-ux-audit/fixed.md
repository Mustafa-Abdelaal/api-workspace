# Fixed This Run — UX Audit 2026-10-06

## Form first, JSON opt-in (user request) · `3264f90`

**Root cause.** `OpenApiMapper::requestBody()` returned `'raw'` for `application/json`, so every Source Sync push and OpenAPI file import stored JSON bodies as Raw. Postman import, History's Load into Run and Example seeding each had their own `'raw'` fallbacks. Making Form the default was not enough on its own: Form rows were text-only and Send stringified every value, so `5` would have become `"5"`.

**Change.** Typed Form rows (`FormBodyRow.literal`, a per-row **Sent as** select, `formRowsToObject` as the one place rows become the dispatched object); every importer, restore and seed opens in Form through `defaultBodyMode()`, which returns Raw only for a body the rows can't hold exactly (text, a top-level list, a bare `{{variable}}`, a 16+ digit number, an empty or whole-number key). Switching Raw → Form re-reads text edited in Raw. Hard rule: CLAUDE.md Rule 14, `docs/rules/frontend.md` "Form First, JSON Opt-In", review rule UI-12.

**Verified.** Imported an OpenAPI spec with a JSON body live: the endpoint opened in Form with typed rows and Send dispatched `{"customer":"Ada","quantity":3,"gift":true,"tags":["a","b"],"address":{}}`. Two review rounds; 12 findings fixed (dirty-diff on imported bodies, Urlencoded seeding, lossy import of large numbers, stale-body re-read, templated retype, grid alignment).

## UX-step-body-rows-stringify — Step body rows turned typed values into strings · P2 · Both · `1f6b301`

**Root cause.** `bodyTextToRows` used `String(val)` and `bodyRowsToText` re-stringified every value, so editing one row of a step prefilled from `{"qty":2,"vip":true}` saved `"2"` and `"true"`.
**Change.** `StepBodyRowDraft` is now the request builder's typed row; `StepBodyRows` gets the **Sent as** select; a loaded or example-prefilled body opens in Form through `defaultBodyMode()`.
**Verified.** 376 scenario/stepDraft tests; live: a step body row set to Number in the Workflow editor. One review round, all findings fixed.

## UX-history-clear-blast-radius — Clear history didn't say what it deletes · P3 · Beginner · `c9af7cd`

**Root cause.** `RequestJournal` confirmed with "Clear requests? This cannot be undone." for an endpoint's history, which every project member shares.
**Change.** One `clearMessage` for both dialogs: the count, "Everyone on the project loses them" for an endpoint, "this browser's journal" for the local one.
**Verified.** Two new tests; the old dialog was walked live. Copy-only, no review.
