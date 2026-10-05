# Feature Backlog

Items tracked here are explicitly deferred from active phases. They are **not** in scope until promoted to a phase doc — with one exception: S-size rows in the **UX Audit Queue** section (written by the `ux-audit` skill) count as promoted when the user runs `/ux-audit fix`. Each entry records the decision date, the reason for deferral, and enough design context to resume without re-litigating the decision.

---

## Postman Two-Way Sync

**Narrowed:** one-way export (a project downloaded as a Postman v2.1 collection) shipped in Phase 8 B1. What stays deferred is keeping a project and a Postman collection in sync both ways — re-importing onto existing endpoints instead of creating new ones, or pushing changes to Postman.

**Deferred from:** Original Phase 4 scope

**Why deferred:** Import and one-way export cover moving work in and out. Two-way sync needs a stable identity for every item on both sides and a merge story for conflicting edits, and it has to keep up with Postman's schema evolution.

---

## Full Pre-/Post-Request Script Engine

**Promoted:** to Phase 8 Track D (`docs/phase-8.md`), 2026-09-26. This entry is removed in the commit that ships it.

**Deferred from:** Phase 4 (user scripts beyond chain rules)

**Why deferred:** Chain rules cover the primary use-case (token extraction). A full JS scripting sandbox (like Postman's `pm.` API) is Phase 5+ territory — it requires a sandboxed execution environment (Web Worker or iframe), a script editor with syntax highlighting, and a defined `pm`-equivalent API surface.

**QOL that is in Phase 4 scope:** The "Extract token from response" template button in ScriptsEditor inserts a pre-built chain rule — this is not a full script engine, just a convenience wrapper over the existing ChainRule system.
