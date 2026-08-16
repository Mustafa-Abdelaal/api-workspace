---
name: azure-boards
description: >
  Author a full Agile work-item spine (Epic → Feature → User Story) in Azure Boards for
  milesegyptdt/WMS — INVEST-shaped, tracer-bullet-sliced stories, Fibonacci points, fixed
  QC/Reviewer/Classification fields, generated Test Cases, and UML links. User-invoked only
  (/azure-boards). Replaces the retired to-tickets skill — this is now the one place that
  decomposes a spec/plan/conversation into published Azure Boards work items.
disable-model-invocation: true
---

# Azure Boards: Agile Work-Item Authoring

Turns a topic, spec, or conversation into a real Epic → Feature → User Story **spine** in
Azure Boards, each level carrying its full set of Agile fields — not just a title and a
description dump.

## Fixed context (this project only)

- Organization: `https://dev.azure.com/milesegyptdt/` — Project: `WMS`
- QC on every testable item: **Adham Ayad** (`adham@isupply.com.eg`)
- Reviewer on every testable item: **the invoking user** — resolve at runtime with
  `az account show --query user.name -o tsv`, never hardcode a name
- Full field ref names, CLI recipes, and constants live in `.claude/skills/azure-boards/REFERENCE.md` — read it before
  publishing anything; don't improvise a field name from memory.

## Prerequisites

```
az account show -o none
az devops configure -l
```

If either fails, tell the user what's missing (`az login`, or
`az devops configure --defaults organization=https://dev.azure.com/milesegyptdt/ project=WMS`)
rather than silently working around it.

## The spine

Every work item below Epic must have exactly one parent one level up:
`Story → Feature → Epic`. Never publish a Story without a Feature parent, or a Feature
without an Epic parent. If the user hasn't named one, ask which existing Epic/Feature this belongs
under (search with `az boards query`), or draft the missing parent first.

## Workflow

### 1. Gather the ask

Read the conversation, spec, or topic the user handed over. If they pointed at an existing
Epic/Feature (ID or title), fetch it — `az boards work-item show --id <id>` — and read its
description rather than assuming what it covers.

If you haven't already explored the codebase, do so before drafting — use the project's domain
glossary vocabulary throughout, respect any ADRs in the area you're touching, and look for
prefactoring opportunities ("make the change easy, then make the easy change") before slicing
Stories in step 3.

### 2. Draft the spine

Propose the Epic (if new), Feature(s), and User Stories as a numbered outline. Every Story in
**As a / I need to / so that** form, immediately followed by a brief description (2–4 sentences,
plain prose) explaining what the story actually delivers and why — not a restatement of the title.
Both go in `System.Description`, story statement first.

### 3. Split to INVEST — and cut vertically

Run every Story through INVEST — Independent, Negotiable, Valuable, Estimable, Small, Testable.
Failing **Small** or **Testable** means split it further; this is the granularity gate. "As
granular as possible" concretely means: no Story is proposed at 13 points or above (see the
Fibonacci table in `.claude/skills/azure-boards/REFERENCE.md`) — split first, propose second.

Each Story should also be a **tracer bullet** — a vertical slice cutting a narrow but complete path
through every layer it touches (schema/API/UI/tests), demoable or verifiable on its own — never a
horizontal slice of one layer. The exception is a **wide refactor** (a mechanical change — rename a
column, retype a shared symbol — whose blast radius fans across the whole codebase): don't force
that into a tracer bullet, sequence it as expand → migrate → contract instead. Full pattern in
`.claude/skills/azure-boards/REFERENCE.md`.

### 4. Size with Fibonacci

Assign Story Points (1, 2, 3, 5, 8, 13, 20) per `.claude/skills/azure-boards/REFERENCE.md`'s guide table. One line of reasoning
per story — what makes it a 3 and not a 5.

### 5. Draft Acceptance Criteria, DoD, How-to-Test, and a Test Case per Story

Each Story gets three distinct pieces of content, going into three distinct fields (never folded
into the Description — see `.claude/skills/azure-boards/REFERENCE.md` for exact field ref names):

- **Acceptance Criteria** — checklist of functional outcomes.
- **Definition of Done** — engineering-completion checklist (tests written, reviewed, no lint
  errors, QC signed off, etc.) — appended as a clearly labeled subsection of the same field as AC
  (this project has no native DoD field; confirmed absent across all 107 project fields).
- **How to Test** — numbered manual/behavioural verification steps, including at least one
  negative case where the story is permission-gated.

Derive a linked **Test Case** from the How-to-Test steps — don't restate the AC, the Test Case is
the executable steps.

Keep the Description, Acceptance Criteria, DoD, and How-to-Test all in plain, business-readable
language — no class names, file paths, or code blocks. That's implementation detail that goes
stale fast and belongs to whoever picks up the story, not to the ticket. Exception: a
prototype-derived snippet that encodes a decision more precisely than prose can (a state machine,
schema, or type shape) may be inlined — trimmed to the decision-rich parts, noted as coming from a
prototype.

### 6. Ask the two things only the user can answer

For the Epic/Feature (or per-Story, if they genuinely diverge): ask **Priority**
(Critical/High/Medium/Low) and **Delivery date**. This is a hard stop — do not guess or default
either.

### 7. Confirm the draft

Present the full spine (Epic → Feature → Stories) with points, priority, delivery date, and each
Story's blocking edges (which other Stories, if any, must land first) as a numbered outline. Ask
the user: does the granularity feel right (too coarse / too fine)? are the blocking edges correct —
does each Story depend only on Stories that genuinely gate it? should anything be merged or split
further? Get explicit sign-off before publishing — every item from here on is a real, team-visible
Azure Boards artifact.

### 8. Publish in dependency order

Epic → Feature (parent = Epic) → Story (parent = Feature) → Test Case (Tested-By the Story). Where
Stories block each other beyond the shared Feature/Epic parent, publish the blockers first, so each
Story's blocking-edge link can reference a real work item ID. Exact commands and the fixed-value
field table (QC, Reviewer, Tags, Classification, Priority mapping) are in
`.claude/skills/azure-boards/REFERENCE.md` — follow it field-for-field.

Guardrails on every create: don't set `State` (let it default) or `Assigned To` (leave unassigned
so it's grabbable); never use the `in Take` work item type — that's a separate, human-driven triage
front door, not part of this flow; never close or modify any existing parent work item.

After creating each item, verify placement before moving on:

```
az boards work-item show --id <id> --query "fields.\"System.TeamProject\"" -o tsv
```

If it isn't `WMS`, delete it (`az boards work-item delete --id <id> --yes`) and recreate with
`--organization`/`--project` corrected — don't leave a misplaced item behind.

### 9. Attach UML — when the change touches the domain model

If the Story/Feature adds or changes an entity, state machine, or flow, invoke `update-umls` first
to update the relevant `docs/uml/*.md` file, then link it to the Story via a **Hyperlink** relation
(this repo keeps UML as Mermaid-in-Markdown in Azure Repos, not rendered images — link the file,
don't attach a binary). Skip this step outright for a pure UI/copy/config story with no new entity
or flow — don't force a diagram that adds nothing.

### 10. Link related work beyond the spine

The spine (parent/child) and Tested-By are already linked in step 8. On top of that: if a Story
depends on another Story that isn't its parent/child, add a **Predecessor/Successor** link; if two
Stories are merely topically related with no ordering, use a **Related** link. Don't leave a
cross-cutting dependency implicit in prose.

### 11. Report

Summarize every created item in one table — ID, type, title, parent, points, priority — in
creation order, with links.

## Local file fallback (only if explicitly requested)

Only write to a local file instead of Azure Boards if the user's invocation explicitly asks for one
(e.g. "write to a local file", "--local"). Never fall back to it silently just because publishing
failed — surface the failure instead. Template and rules in
`.claude/skills/azure-boards/REFERENCE.md`.

## Common failure modes

| Failure | Instead |
|---|---|
| Publishing a Story before its Feature/Epic exists | Create/confirm the parent first — see "The spine" |
| A Story sized 13+ | Split it — re-run step 3 |
| A Story slicing one layer at a time | Cut vertically — re-run step 3 (wide refactors are the sequenced exception) |
| AC / DoD / How-to-Test folded into Description | Use the dedicated fields — see `.claude/skills/azure-boards/REFERENCE.md` |
| Guessing Priority or Delivery date | Ask — step 6 is a hard stop |
| Skipping placement verification | Every `work-item create` gets a `show --query TeamProject` check |
| A `--fields` entry errors for a given type | Drop that one field for that type, keep the rest, note the omission in the report — don't fail the whole item |
| Setting `State` or `Assigned To` on creation | Leave both default/unassigned — keeps items grabbable |
| Using the `in Take` work item type, or closing/modifying an existing parent | Neither is part of this flow — it only creates and links, never mutates other items |