# Reference: Azure Boards field map & commands (milesegyptdt/WMS)

Verified live against the org on 2026-07-29 (`az devops invoke --area wit --resource fields
--route-parameters project=WMS --api-version 7.1`, plus per-type spot checks via
`workItemTypesField`). Re-verify if a command in here starts erroring — fields and iterations
drift.

## Fixed identities & constants

| What | Value |
|---|---|
| Organization | `https://dev.azure.com/milesegyptdt/` |
| Project | `WMS` |
| Repo (for UML Hyperlinks) | `wms-backend` — web path `https://dev.azure.com/milesegyptdt/WMS/_git/wms-backend?path=<repo-relative-path>&version=GBdevelop` |
| QC | Adham Ayad — `adham@isupply.com.eg` |
| Reviewer | the invoking user — resolve with `az account show --query user.name -o tsv` at runtime |

**Always pass `--organization` and `--project` explicitly on every `work-item create`, even though
`az devops configure -l` reports them as defaults.** This command has been observed to silently
ignore those defaults and create the item in the wrong project, with no error. `relation
add`/`show`/`update` resolve by id and don't need `--project`.

## Field map

| Concept | Field ref name | Type | Set on |
|---|---|---|---|
| Story/Feature/Epic narrative | `System.Description` | html | all types |
| Story form (As a/I need to/so that) | goes in `System.Description`, prefixed before a brief explanatory description (2–4 sentences) | html | Story |
| Acceptance Criteria + Definition of Done | `Microsoft.VSTS.Common.AcceptanceCriteria` | html | Story (DoD as a labeled subsection under the AC checklist — no native DoD field exists in this project) |
| How to Test | `Custom.HowtoTest` | html | Story, mirrored into the linked Test Case's Description |
| Story Points | `Microsoft.VSTS.Scheduling.StoryPoints` | double | **Story only** — not Feature/Epic |
| Priority (native, drives board sort) | `Microsoft.VSTS.Common.Priority` | integer 1–4 | all types |
| Priority (label, mirrors the native value) | `Custom.StoryPriority` | string | Story |
| Delivery date | `Custom.Deliverydate` | dateTime (`YYYY-MM-DD`) | Feature and/or Story, whichever level the user answered step 6 at |
| QC | `Custom.QC` | string | Story, Test Case (not Epic/Feature — they're not directly testable) |
| Reviewer | `Custom.Reviewer` | string | Story, Test Case |
| Tags | `System.Tags` | string, `; `-separated | all types |
| Classification | `System.AreaPath` + `System.IterationPath` | tree path | all types — Area is always `WMS` (only node in this project); Iteration: match the Delivery date to a Release window below, or ask the user if none fits |

Priority label mapping (native integer → `Custom.StoryPriority` text):

| Priority | Label |
|---|---|
| 1 | Critical |
| 2 | High |
| 3 | Medium |
| 4 | Low |

## Fibonacci sizing guide

| Points | Meaning |
|---|---|
| 1 | Trivial — copy/config change, no branching logic, <2h |
| 2 | Small isolated change, one file/layer, ~half day |
| 3 | Standard vertical slice touching 2–3 layers, ~1 day |
| 5 | Moderate feature, a few edge cases/states, ~2–3 days |
| 8 | Complex feature, multiple states/permissions, cross-module, ~1 week |
| 13 | Large — should be split before publishing (fails INVEST "Small") |
| 20 | Epic-sized — refuse at Story level, push back to re-slicing at the Feature |

## Default Definition of Done (append/adjust per story)

```html
<hr/><p><b>Definition of Done</b></p>
<ul>
  <li>Unit/feature tests written and passing</li>
  <li>Code reviewed and approved</li>
  <li>QC sign-off from Adham Ayad</li>
  <li>No linting errors (Pint / ESLint as applicable)</li>
  <li>Deployed to a testable environment</li>
</ul>
```

## Iterations (`az boards iteration project list --project WMS`) — re-check, this drifts

| Path | Window |
|---|---|
| `WMS\Iteration\Release 1` | 2026-07-28 → 2026-08-01 |
| `WMS\Iteration\Release 2` | 2026-08-02 → 2026-09-01 |
| `WMS\Iteration\Iteration 1/2/3` | unscheduled backlog buckets, no dates |

## Wide refactor: expand → migrate → contract

A **wide refactor** is one mechanical change — rename a column, retype a shared symbol — whose
blast radius fans across the whole codebase, so a single edit breaks thousands of call sites at
once and no vertical-slice Story can land green. Sequence it instead:

1. **Expand** — add the new form beside the old so nothing breaks. One Story.
2. **Migrate** — move call sites over in batches sized by blast radius (per package, per
   directory), each batch its own Story blocked by the expand Story, keeping CI green batch to
   batch because the old form still exists.
3. **Contract** — delete the old form once no caller remains, in a Story blocked by every migrate
   batch.

When even the batches can't stay green alone, keep the sequence but let them share an integration
branch that all block a final integrate-and-verify Story — green is promised only there.

## Local file fallback template (only if explicitly requested)

Write one `work-items.md` in the repo root, nesting the full spine, blockers noted per Story:

```markdown
# Work Items: <short name>

One-line summary. Reference the source spec/conversation if there is one.

## Epic: <title>
<one-line summary>

### Feature: <title>
**Priority:** <label> · **Delivery date:** <date>

#### Story: <title>
**As a** <actor>, **I need to** <capability>, **so that** <benefit>.

<brief 2-4 sentence description of what this delivers and why>

**Points:** <fib> · **Blocked by:** <story titles, or "None — can start immediately">

- [ ] Acceptance criterion 1
- [ ] Acceptance criterion 2

**Definition of Done:** ...
**How to test:** numbered steps, including one negative/permission case...

#### Story: <title>
...
```

Avoid file paths or code snippets in this file too — same rule as the field content, they go stale
fast.

## Tag vocabulary

- Layer: `backend`, `frontend`, `mobile` — every layer actually touched, not just one
- Feature name: kebab-case of the Feature title, e.g. `printable-document-templates`
- Anything else relevant: permission name, integration name, module name, etc.

## Commands

### Create Epic

```bash
az boards work-item create \
  --organization "https://dev.azure.com/milesegyptdt/" --project "WMS" \
  --type "Epic" --title "<title>" \
  --description "<html>" \
  --fields "Microsoft.VSTS.Common.Priority=<1-4>" "System.Tags=<tag1>; <tag2>" \
  -o json
```

### Create Feature (parent = Epic)

```bash
az boards work-item create \
  --organization "https://dev.azure.com/milesegyptdt/" --project "WMS" \
  --type "Feature" --title "<title>" \
  --description "<html>" \
  --fields \
    "Microsoft.VSTS.Common.Priority=<1-4>" \
    "Custom.Deliverydate=<YYYY-MM-DD>" \
    "System.AreaPath=WMS" "System.IterationPath=WMS\\Release <n>" \
    "System.Tags=<tags>" \
  -o json

az boards work-item relation add --id <feature-id> --relation-type parent --target-id <epic-id> \
  --organization "https://dev.azure.com/milesegyptdt/"
```

### Create User Story (parent = Feature)

```bash
az boards work-item create \
  --organization "https://dev.azure.com/milesegyptdt/" --project "WMS" \
  --type "User Story" --title "<title>" \
  --description "<p><b>As a</b> <actor>, <b>I need to</b> <capability>, <b>so that</b> <benefit>.</p><p><brief 2-4 sentence explanation of what this delivers and why></p>" \
  --fields \
    "Microsoft.VSTS.Common.AcceptanceCriteria=<html AC checklist>+<html DoD block>" \
    "Custom.HowtoTest=<html numbered steps incl. one negative/permission case>" \
    "Microsoft.VSTS.Scheduling.StoryPoints=<fib>" \
    "Microsoft.VSTS.Common.Priority=<1-4>" "Custom.StoryPriority=<label>" \
    "Custom.QC=Adham Ayad" "Custom.Reviewer=<current user>" \
    "System.AreaPath=WMS" "System.IterationPath=WMS\\Release <n>" \
    "System.Tags=<tags>" \
  -o json

az boards work-item relation add --id <story-id> --relation-type parent --target-id <feature-id> \
  --organization "https://dev.azure.com/milesegyptdt/"
```

### Create Test Case + link Tested-By

```bash
az boards work-item create \
  --organization "https://dev.azure.com/milesegyptdt/" --project "WMS" \
  --type "Test Case" --title "Test: <story title>" \
  --description "<html: same How-to-Test steps as the Story>" \
  --fields "Custom.QC=Adham Ayad" "Custom.Reviewer=<current user>" "System.Tags=<tags>" \
  -o json

az boards work-item relation add --id <story-id> \
  --relation-type "Tested By" --target-id <test-case-id> \
  --organization "https://dev.azure.com/milesegyptdt/"
```

**Note:** despite `relation list-type` reporting the reference name as
`Microsoft.VSTS.Common.TestedBy-Forward`, `az boards work-item relation add --relation-type` rejects that
string ("not valid") and only accepts the friendly name `"Tested By"` — confirmed live 2026-08-01. The
same friendly-name-only behavior likely applies to `predecessor`/`related` below; those happened to also
match a hardcoded CLI alias so they weren't hit, but verify against the friendly name first if either
errors.

### Verify placement (run after every create)

```bash
az boards work-item show --id <id> --query "fields.\"System.TeamProject\"" -o tsv
```

If it isn't `WMS`, delete (`az boards work-item delete --id <id> --yes`) and recreate with the
project flag corrected.

### Link UML (Hyperlink relation, not a binary attachment)

```bash
az boards work-item relation add --id <story-id> --relation-type Hyperlink \
  --target-url "https://dev.azure.com/milesegyptdt/WMS/_git/wms-backend?path=/docs/uml/02-state-machines/sales-order.md&version=GBdevelop" \
  --organization "https://dev.azure.com/milesegyptdt/"
```

If the user supplies an actual image file instead of a repo-tracked Mermaid diagram, a binary
attachment is possible via `az devops invoke --area wit --resource attachments --http-method POST
--in-file <path> --media-type application/octet-stream --query-parameters fileName=<name>
--api-version 7.1`, then link the returned URL with `--relation-type AttachedFile`. This path is
unverified end-to-end in this org — confirm the response shape before relying on it.

### Cross-links beyond the spine

```bash
# Story A depends on Story B (B must land first)
az boards work-item relation add --id <A-id> --relation-type predecessor --target-id <B-id> \
  --organization "https://dev.azure.com/milesegyptdt/"

# Topically related, no ordering
az boards work-item relation add --id <A-id> --relation-type related --target-id <B-id> \
  --organization "https://dev.azure.com/milesegyptdt/"
```

### Relation type reference names (`az boards work-item relation list-type`)

| Friendly name | Reference name |
|---|---|
| Parent / Child | `System.LinkTypes.Hierarchy-Reverse` / `-Forward` |
| Predecessor / Successor | `System.LinkTypes.Dependency-Reverse` / `-Forward` |
| Related | `System.LinkTypes.Related` |
| Tested By / Tests | `Microsoft.VSTS.Common.TestedBy-Forward` / `-Reverse` |
| Hyperlink | `Hyperlink` (resourceLink — needs `--target-url`, not `--target-id`) |
| Attached File | `AttachedFile` (resourceLink — needs `--target-url`, not `--target-id`) |