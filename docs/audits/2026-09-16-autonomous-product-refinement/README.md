# Autonomous Product Refinement — 2026-09-16

**Scope:** Whole app, read as Persona A (first-time developer, no Postboy/Postman background) and Persona B (Postman power user). Live Playwright session against the running dev stack (`docker compose up -d` on port 8010 + `npm run dev` on 5173), cross-checked against source, `git log`, and 10 prior audit reports under `docs/audits/`.
**Starting point:** rather than re-auditing cold, this session first read the three most recent prior audits (2026-08-20, 2026-08-22, 2026-08-24) and diffed their open findings against the 30 commits shipped since 2026-08-24, to avoid re-flagging work already done and to find what's still genuinely open.

## Executive Summary

- Re-verified all 9 findings from the 2026-08-24 role-based audit against current source and the live app. **7 of 9 were already fixed** by the team's own subsequent commits (sidebar hover hit-target bug, the dead "Copy as cURL" shortcut, Workflow Thread count/Delay help text, the Workflow empty-state template pointer, folder row on-row affordance, the frontend `CAN_EDIT` 6-way duplication, and the two-ambiguous-Import-buttons P3 — the last resolved by consolidating both into one labeled dropdown rather than the suggested visual tweak). Two remained genuinely open and are carried forward here (see Deferred).
- Fixed 2 of the remaining open findings directly (Delete User's missing cascade-delete warning, the unexplained "Request Schema (DTO)" field).
- Found and fixed one new, more significant issue through direct exploration: the Scratchpad feature (an ad-hoc request builder with its own local request journal, fully built and working) had **no discoverable entry point anywhere in the UI** — reachable only as an incidental side effect of the cURL-import dialog. This directly undercuts the product's own stated identity tension (CLAUDE.md §20: serving both "I just need to hit this endpoint" and the full contract/workflow power-user case). Fixing it surfaced a second, real latent bug (a `?? null` vs `|| null` gap that fired two 404 requests every time a Scratchpad tab was active) that had been invisible simply because nothing ever opened one.
- Explored Command Palette, unsaved-changes guard, theme parity (Wanderer/Duelist), and Admin — all held up well; no further issues found worth changing (see "What's Working").
- **3 fixes shipped, all tested and live-verified; 2 findings deferred with scoping notes; 0 regressions** (full frontend suite: 2945/2948 passing — the 3 failures were one pre-existing, unrelated flaky test in `ScenarioSuiteEditView.test.tsx`, confirmed flaky by rerun in isolation, not touched this session).

## Beginner Experience (Persona A)

The core "select a project → select/create an endpoint → send → read the response" path is clear and well-labeled, with feature cards explaining Contracts/Examples/Method+Path right at the point a first-timer needs them (`WorkspacePage.tsx`'s `EmptyState`). The one real gap found was structural, not cosmetic: **there was no way to just try the tool** without first committing to a saved Endpoint entity — exactly the friction Postman-style tools avoid with an untitled first tab. That's now fixed (see Fixed). The unsaved-changes guard (`"tasks" has unsaved changes. Save them before closing, or discard them?"` with Cancel/Discard/Save-and-close) is a good example of the app getting a risky moment right — clear, three explicit choices, no ambiguity.

## Power User Experience (Persona B)

Command Palette (Ctrl+Shift+K) is fast, fuzzy, method-color-coded, and searches across endpoints/resources/workflows/environments/projects in one place — genuinely good, no changes made. The keyboard shortcut surface (cURL import/copy/edit, tab switching, environment cycling, format-JSON, sidebar search) is fully wired and matches what `ShortcutsDialog` advertises — the one gap the 2026-08-24 audit found (dead "Copy as cURL" binding) is already fixed. The RBAC gap (QA can never edit, anywhere — see Deferred) is the one place a power-user persona with a legitimate need (a senior QC who should be allowed to edit) hits a hard wall, not a soft default.

## Cross-Cutting Findings

**Navigation / Discoverability:** Scratchpad's missing entry point (fixed) was the standout finding — a fully-built feature with zero UI path to it is a more valuable class of bug to find than surface polish, per this session's own operating principle.

**Feedback/state:** Delete User's confirmation dialog undersold its own blast radius (cascade-deletes owned projects) — fixed. The manual-save/unsaved-changes model (a major recent architecture shift per git history) held up well under direct testing — no issues found.

**Contracts:** The one remaining unexplained-jargon field flagged by the prior audit (DTO) is now fixed with inline help text, matching the pattern already used for Workflow's Thread count/Delay fields.

**Permissions:** Still a hard structural gap (see Deferred) — re-confirmed unchanged since 2026-08-24, correctly scoped by that audit as requiring dedicated planning, not a quick-fix pass.

**Visual consistency:** Spot-checked the new Scratchpad CTAs and Command Palette in both Wanderer (light) and Duelist (dark) — both read cleanly, ghost-button restraint respected, no washed-out or over-bright regressions. No other theme issues found in the surfaces touched this session.

## Fixed

See `fixed.md` for full detail per item. Summary:

1. **[P1] Scratchpad had no discoverable entry point** — added a secondary "Or send a quick request" action to all three workspace empty states; found and fixed a real latent bug (empty-string `projectId` not caught by `?? null`) firing 404s on every Scratchpad open, invisible until the entry point existed to trigger it.
2. **[P2] Delete User confirmation didn't disclose cascade-deleted owned projects** — now lists them by name.
3. **[P2] "Request Schema (DTO)" field had no inline explanation** — added help text matching existing patterns.

All three: typechecked clean, covered by new/updated tests, live-verified in the running app with screenshots (`screenshots/`).

## Deferred

See `deferred.md` for full detail. Summary:

1. **[P0 — structural] QA/QC role can never edit endpoints anywhere** — re-confirmed unchanged since the 2026-08-24 audit; genuinely requires a schema-level authorization redesign (30+ backend call sites), correctly out of scope for a friction-fix session per that audit's own recommendation.
2. **[Secondary/low-risk] Backend `[Owner, Backend]` role-list still duplicated 28+ times** — frontend side already collapsed to one constant; backend wasn't, and touching it now would be wasted motion ahead of the RBAC redesign above, which will rewrite these same call sites anyway.

## Recommended Next Sessions

1. **Scope and design the per-project/per-user editor-capability override** (the P0 structural RBAC gap above) as its own planning session before implementation — decide between a `project_members.can_edit_override` column vs. a fuller policy table, and only then touch the 28+ backend call sites plus the Members tab UI.
2. **Run a dedicated accessibility keyboard-only pass over the Workflow/Scenario Suite editor and Concurrency run views** — these are the newest, most information-dense surfaces in the app and the least recently re-audited for a11y specifically (the last dedicated a11y sweep, 2026-08-17, predates the Duelist/Wanderer rebrand and several subsequent Workflow features).
3. **Audit the manual-save/draft-diff model's edge cases under real concurrent editing** (e.g. two browser tabs on the same endpoint, or a save landing after a `syncDraftFromServer` reconciliation) — this session verified the single-tab happy/dirty/guard path is solid, but multi-tab/multi-session interaction with the relatively new (2026-08-30) manual-save model wasn't exercised.
