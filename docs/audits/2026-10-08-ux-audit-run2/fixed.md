# Fixed This Run — UX Audit 2026-10-08 (second run)

Three slices, three commits plus the report commit. Every slice went through the `reviewer` subagent, and each was approved in its first round.

## UX-curl-import-preview-json — The cURL import preview showed the body as one line of JSON · P2 · S · Both · `3126201`

**Root cause.** `CurlImportDialog.tsx` rendered `parsed.body` in a `<pre>`. This was the one import surface left that showed a body as JSON by default (Rules 13 and 14).
**Change.** The preview puts the body under a **Body** label, in the same style as the existing **Params** label. It uses the shared `JsonBlock`: a Readable view (labelled rows, `Yes`/`No`, lists as chips, nested objects as sections) with a **Readable | JSON** toggle that shows the exact text as pasted. Form-encoded text still renders verbatim, with no toggle.
**Verified.** Live in Duelist and Wanderer with a nested body (`plate`, `capacity_kg`, `active`, `tags[]`, `owner{}`). `contrast-scan.js` found 0 failures in the dialog in either theme. Two new tests cover a JSON body opening in Readable with the JSON one switch away, and a form-encoded body showing verbatim. Review: APPROVE, no findings.

## UX-form-empty-object-body — A `{}` body opened in Form and was dropped on Send · P3 · S · Both · `314056f`

**Root cause.** `defaultBodyMode('{}')` returned `'form'`, and `serializeFormRowsToJson([])` returns `''`, so a Form tab with no rows sends no body. `openingBodyMode()`, the Postman importer and the Example dialog each had their own guard. These paths had none: History's Load into Run (`loadFromHistory`), History restore (`buildHistoryRestore`), Workflow steps (`defaultForm`), the Workflow example prefill, and cURL import / example prefill (`loadExampleIntoDraft`, `replaceDraft`).
**Change.** The check now lives in `defaultBodyMode()`. A non-empty body whose rows parse to zero keys opens in Raw, the same as a list or text. `openingBodyMode()` and the Example dialog call it directly, and their own guards are removed. `buildHistoryRestore`, which parses the body itself, gets the same check. `docs/rules/frontend.md`, the handbook and the README now list `{}` among the bodies that open in Raw.
**Verified.** Live: Import cURL with `-d '{}'`, then Run Only, opens the Scratchpad body in Raw holding `{}`. Five new tests (unit, history restore, step draft, and two store actions) fail on the old code. Review: APPROVE. Its one Suggestion was to add the store-level tests; they were added.
**Not fixed (separate finding).** The backend's `array` cast stores a saved `{}` Example or step body as `[]` (`UX-saved-empty-object-becomes-list`, ⚑).

## UX-session-expired-silent + UX-login-token-help — Silent session expiry; Token tab didn't say what to paste · P3 · S · Both / Beginner · `d58ab8b`

**Root cause.**
- When `useMe` got a 401, it cleared auth and the redirect happened without a word.
- The Token tab asked for a "Bearer token". Login-by-token actually matches the stored `personal_access_tokens.token` value, which is what Profile → Access Token shows, so a real Bearer token is rejected. The previous session hit this in the live walk.

**Change.**
- A 401 now shows `toast.info('Your session expired. Sign in again.')` with a fixed id, so repeated 401s don't stack. When auth is cleared is unchanged.
- The Token tab's placeholder now says "access token".
- A help line under the field, linked with `aria-describedby`, says: "Copy it from Profile → Access Token, or ask whoever gave you access."
- The handbook names the cases that end a session.
- The handbook's claim that other browsers stay signed in after a logout is corrected.

**Verified.**
- Live: after the browser's token was deleted in the dev DB, reloading `/workspace` landed on `/login` with a single toast.
- The help line passes the Wanderer contrast scan.
- Tests cover three cases: a 401 clears auth and toasts once, a 500 keeps the session with no toast, and the field's accessible description.
- Review: APPROVE with 2 Suggestions, both applied. The handbook now covers the sign-in-elsewhere case, and the `useMe` JSDoc no longer says "silently". The first Suggestion surfaced the ⚑ `UX-auth-one-session-per-account`.
