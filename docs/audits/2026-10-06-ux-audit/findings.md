# Open Findings — UX Audit 2026-10-06

The 2026-10-05 findings stay in [that report](../2026-10-05-ux-audit/findings.md). This run's new open findings:

## UX-form-nested-values — List and Object rows are typed as text

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Both |
| **Lens** | Efficiency · Consistency with Rule 14 |
| **Evidence** | `FormBodyEditor.tsx` Value input for a List or Object row (a `tags` row = `["a","b"]`, an `address` row = `{}`). Review round 1 finding 3. |
| **Repro** | 1. Import a spec whose request body has an array or object field. 2. Open the endpoint → Body. 3. To add a list item, type `[{"sku":"A"}]` into the one-line Value box. |
| **Why it matters** | Imported nested fields are exactly where users need to add data, and today that means typing JSON. |
| **Direction** | A small nested editor: a List row expands into add/remove item rows, an Object row into indented key/value rows (same Sent-as menu per child). |
| **Size** | M |
| **Fix-now?** | No — size M and a new reusable pattern. |

## UX-step-rawform-reread — Step body keeps stale rows after a Raw edit

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Power |
| **Lens** | Feedback/state |
| **Evidence** | `ScenarioStepCard.tsx` Form tab click (`bodyRows` kept when non-empty); the main builder's `setBodyMode` re-reads edited text since `3264f90`. |
| **Repro** | 1. Edit a Workflow → add a step with body rows. 2. Switch Body to Raw, change the JSON. 3. Switch back to Form: the rows are the old ones, and saving persists them. |
| **Why it matters** | A silent loss of an edit, the same one fixed in the request builder. |
| **Direction** | Reuse the `setBodyMode` rule: re-read the rows when the Raw text differs from what the rows serialize to. |
| **Size** | S |
| **Fix-now?** | Yes next run — S, frontend-only, an existing pattern to copy. |
