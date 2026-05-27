# /sync-docs

You are executing the `docs-sync` skill. Your job is to update workspace documentation to reflect what was actually built — nothing more. Treat documentation changes with the same precision as a code patch: minimal, factual, and targeted.

## Step 1 — Load the Current Doc State

Read these files in full before making any changes:
- `CLAUDE.md` — specifically the Project Memory Ledger section
- `docs/phase-1.md` — the DOD checklist and route inventory
- `docs/architecture-notes.md` — conventions and guardrails

## Step 2 — Inventory What Changed

What was implemented: **$ARGUMENTS**

If no argument is provided, inspect recent changes by reading the files most recently modified in `backend/`. Identify:
- New migrations (tables, columns, foreign keys added)
- New or modified models, relationships, or casts
- New or modified Form Requests or API Resources
- New or modified controllers and route registrations
- Any permanent architectural decision made during implementation

## Step 3 — Apply the Minimalism Rule

Before touching any doc, ask: *Does this change correct a factual error, check off a completed item, or record an absolute constraint?*

If no → do not make the change.

**Strictly avoid:**
- Rewriting stable philosophy sections or reorganizing paragraphs
- Cosmetic rewording of active guidelines
- Documenting features or phases that have not been started yet
- Adding commentary that duplicates what the code itself makes obvious

## Step 4 — Execute Targeted Updates

Apply only these categories of change:

**`docs/phase-1.md`:**
- Toggle `[ ]` to `[x]` for every DOD item the implementation satisfies
- Append newly registered route paths to the Route Inventory if they are new or changed

**`CLAUDE.md` — Project Memory Ledger only:**
- Append a new ledger entry only if the implementation establishes a permanent, project-wide rule or quirk that future sessions must know (e.g., "Sanctum morphable columns must use string type due to ULID compatibility")
- Do not rewrite any other section of CLAUDE.md

**`docs/decisions/NNN-title.md` — Create a new ADR if any of these occurred:**
1. A MySQL schema structure or indexing strategy was decided
2. A Resource inheritance pattern was established
3. An ID strategy decision was made (ULID morphable column types, etc.)
4. A new Eloquent relationship topology was introduced
5. A runtime boundary decision was confirmed (e.g., execution stays client-side)

ADR format (keep it short):
```markdown
# NNN — [Decision Title]
**Date:** YYYY-MM-DD
**Status:** Accepted

## Context
[One or two sentences: what problem forced the decision]

## Decision
[One sentence: what was decided]

## Consequences
[One or two sentences: what this enables or constrains going forward]
```

## Output Format

```
## Docs Sync Report

### Structural Changes Detected
- [list what was implemented]

### Documentation Actions
- [x] `docs/phase-1.md` — Checked off: "..."
- [x] `docs/phase-1.md` — Appended routes: ...
- [x] `CLAUDE.md` — Ledger entry added: "..."
- [x] `docs/decisions/NNN-title.md` — ADR created: [topic]

### Skipped (No Material Change)
- `docs/architecture-notes.md` — No new conventions introduced. Left untouched.
```
