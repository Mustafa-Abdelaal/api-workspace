# Fixed This Run — UX Audit 2026-10-08

Three slices, three commits plus this report. Every slice went through the `reviewer` subagent.

## UX-form-existing-raw-bodies — Endpoints stored as Raw still opened on JSON · ⚑ settled (A) · Both · `ff2c851`

**Root cause.** `3264f90` made the importers write `body_mode: form`, but endpoints created before it keep `raw`, and Source Sync writes a body only when it creates an endpoint. `RequestPanel` passed the stored `body_mode` straight into the tab's draft. The dev DB had 107 such endpoints, among them the user's synced `POST /auth/login`.
**Change.** `openingBodyMode()` / `openingBody()` in `lib/serializeBody.ts`: a stored Raw opens in Form whenever `defaultBodyMode()` says the rows can hold it. A saved `{}` stays Raw, because empty rows send no body. The tab seed and both sides of the unsaved-changes diff go through it, so opening isn't an unsaved change. A tab switched back to Raw compares verbatim, so saving from Raw isn't one either. Rule 14, `docs/rules/frontend.md` and checklist UI-12 now say that a stored mode is not a default.
**Verified.** Live: `POST /auth/login` (stored raw) opened in Form with `email`/`password` rows and stayed Saved. RTL tests cover a raw-stored 4-space body that opens Saved in Form, and switch-to-Raw-and-save that ends Saved. Review: 1 Important (`{}` lost its body) fixed.

## UX-step-remembered-raw-mode — One Raw click made every new Workflow step Raw · ⚑ settled (B) · Power · `b41cfa6`

**Root cause.** ADR 020 / old finding F-04 stored the last Form/Raw pick for Body and Assertions in `useUIStore` and seeded every new step from it.
**Change.** The store fields, their setters and the mode parameters of `newStepDraft()` / `applyScenarioSuiteTemplate()` were removed. New and template steps start in Form, and a Raw pick stays on its own step. ADR 020 is marked Superseded.
**Verified.** A test switches step 1's Body and Assertions to Raw, then checks that step 1 stays Raw and step 2 opens in Form; it fails on the old code. Review: 2 Important (stale ADR, backlog still asking) fixed.

## UX-example-form-json-default — Example bodies were JSON textareas · P2 · M · Both · `51c42a8`

**Root cause.** `ExampleFormModal.tsx`'s `JsonField` was a JSON textarea opening in JSON mode for both bodies.
**Change.** `BodyField` puts a Form | Raw switch around the Workflow editor's props-driven `StepBodyRows`, whose rows each carry a Sent-as type, and opens through `defaultBodyMode()`. The value is still the JSON text, so the save path is unchanged. Raw text is kept while Form shows the rows, so Raw → Form → Raw without a row edit restores it. `StepBodyRows` takes an optional `label` so the two editors name their inputs apart.
**Verified.** Live: New example opened both bodies in Form. Tests cover typed rows saving as an object, a saved object opening with its types, a list opening in Raw and surviving Raw → Form → Raw, and an untouched edit saving deep-equal (including `{}`). Review: 2 Important (switch wiped a list or Raw edit; guards untested) + 1 a11y suggestion fixed.
