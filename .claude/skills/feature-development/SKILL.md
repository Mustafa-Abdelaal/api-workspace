---
name: feature-development
description: The autonomous end-to-end loop for shipping one slice of work in this repo — a feature, UX fix, audit finding, or phase DOD item. Scope check, plan, implement bottom-up, verify, live UI check, independent review, docs sync, commit with session report. Use for anything beyond a one-line fix, and whenever the user says "next", "go", "build X", "fix these findings", or hands over a list of work.
---

# Skill: feature-development

The user owns the product outcome and UI/UX; you own every implementation decision. Do not ask for confirmation of routine choices — decide, record the decision for the commit report, and keep going. Stop and ask **only** for the items on CLAUDE.md's *Escalate Only When* list.

Work in slices: one coherent, independently shippable change → one commit. For a list of findings or DOD items, loop this skill once per slice. If the list is longer than about 3 slices, hand it to the `batch-run` skill instead (CLAUDE.md §1a *Keep sessions short*).

## 0. Scope

- Active phase and hard stops: CLAUDE.md §1 (Scope Boundary). Anything primarily out of phase → do not build it; report it as deferred (add to `docs/backlog.md` if the user asked for it).
- Anything on the Escalate list → ask before that step, continue everything else.
- Bug with an unclear cause → use the `bug-fix` skill for the diagnosis portion, then return here.

## 1. Understand

1. `graphify query "<the feature or flow>"` to find the affected modules and an **analogue** — the closest existing feature of the same shape (CRUD entity, panel with a list, run-result view, settings tab…). Match its structure, naming, hook layout and test layout. Consistency beats novelty (CLAUDE.md §4a.3).
2. Read the files you will change and their direct consumers. Load rule files per CLAUDE.md §3.
3. If the change is user-visible, read the relevant `docs/handbook/user-guide/` page and `DESIGN.md` so the result matches what users were told and the visual system, and `docs/product/owner-preferences.md` so it matches what the owner wants.

## 2. Plan (stated, not asked)

Write a short plan in your reply: files in dependency order, risks, and the decisions you are making (e.g. "server-enforce, not UI-only, because…"). Keep a running **Decisions** list — it goes in the commit message.

New domain → follow `backend-scaffold` / `frontend-scaffold` / `migration-and-model` / `api-contract-design` for the layer rules. Architecture-level decision → an ADR in `docs/decisions/` (see `docs-sync` for triggers).

## 3. Implement (bottom-up)

- Backend: migration → model → DTO → service → form request → resource → controller → route → feature tests (4-tier: 2xx, 401, 404 cross-tenant, 422; assert values and persistence, not just status).
- Frontend: types → query/mutation hooks → store fields (UI state only) → atoms → panel → route wiring → tests (5-state coverage per `docs/rules/testing.md`).
- A resource shape change updates, in the same slice: Resource → TS type → MSW handler/fixtures → every consumer.
- Write the regression test for a bug *before* the fix and watch it fail.

## 4. Verify

```bash
scripts/verify.sh --fix      # lint, types and the tests related to what you changed (Pint formatting applied)
```

- New migration → also `docker compose exec app php artisan migrate` (the dev DB is separate from the test DB — CLAUDE.md §9).
- Iterate until green. A failure in code you did not touch: confirm it is pre-existing, then leave it and report it — don't fix unrelated code inside this slice. To confirm: `git stash push -u`, run the **exact failing command** (e.g. `docker compose exec -T app php artisan test --filter=X`, `docker compose run --rm --no-deps -T frontend-check npx vitest run <file>`; frontend tests fail on the host and in the dev-server `frontend` container, whose API base URL the mock server doesn't match) — never `verify.sh`, which would see an empty change set and report nothing — then `git stash pop`. If the working tree holds changes you didn't make this session, don't stash at all; report the failure as *pre-existing (unverified)* with the failing output.
- **One full run per feature, never a repeat.** The related run above is all a slice needs. Pre-commit runs the same script on the staged files and skips itself when a green run already covered exactly that code (recorded by the code files' content, so docs, IDE files and notes don't matter), so run `verify.sh` **once** per finished state, not again "to be sure". When the feature's last slice is done (or the queue's last item, for `batch-run`), run `scripts/verify.sh --full --fix` once on the final code, then commit with `Feature: complete` on its own line in the message; `commit-msg` refuses that line without a green full run on exactly that code. A feature that is one slice does both in one go: the full run, then the commit. If the full run fails, fix and re-run it; the fix commits don't need the line.
- **One test run at a time — the host is shared** (the user runs other projects' Docker stacks alongside). Never start `verify.sh`, `vitest` or `php artisan test` while another is running (yours in the background, a reviewer's, a commit's), and don't let a subagent run suites. `verify.sh` sizes vitest workers from the host's free memory and idle cores and runs them `nice`d, so a busy machine means a slower run and is far less likely to starve or crash. A run longer than the 10-minute Bash cap goes in the background (`run_in_background`), then wait for its notification — don't start another check meanwhile.
- Page tests timing out at 15s while the host is busy is contention, not your change: re-run the failing file alone before suspecting the code, and never raise a timeout to get green.

## 5. Live UI check (any user-visible change)

Tests prove behavior; they don't prove it looks and feels right, which is what the user actually judges.

1. Make sure the app is running (`docker compose ps`; start the Vite dev server with `docker compose up -d frontend` if needed, and read its host port from `docker compose port frontend 5173`).
   Sign in as an existing dev user with `scripts/dev-login.sh`, run from the repo root: `--project "<name>"` lists a project's members with their role and edit right, and `scripts/dev-login.sh <email>` prints `token_tab_login=…` for the login screen's **Token** tab and `api_bearer=…` for `curl`. Pick the role the change is about (owner, a member without edit rights…), and sign out at the end of the walk. Don't mint tokens or reset passwords with tinker; use the script.
2. With the Playwright MCP: walk the changed flow as a user would, including the empty, error and loading states you built. Check `browser_console_messages` for errors.
3. Screenshot the changed surface and look at it — overflow, clipped text, density per `docs/rules/postman-ui.md`. Cover **both light and dark** only when the diff touches colors, theme tokens, contrast-bearing classes or a new/redesigned surface (check contrast: `-700`, not `-600`, for small status text on light); a behavior-only change needs one theme. Add a narrow width (≈1100px) only if layout changed.
4. For a new or redesigned surface, run the `impeccable` skill's critique on it and fix what it flags that is in scope.

Keep screenshots in the scratchpad. A visual-guide image this change made stale is logged, not retaken (§7).

When the walk is done, close the Playwright browser and stop the `frontend` container (`docker compose stop frontend`) if you started it for the walk, before the next `verify.sh` or commit, so test workers aren't competing with them. If the containers were down when you began, `docker compose stop` them only after your last slice's commit (CLAUDE.md §1a "Stop what you start"): backend checks need the app container.

## 6. Independent review

Launch the `reviewer` subagent (Agent tool, `subagent_type: "reviewer"`) with: the task statement as the user gave it, the slice's scope, and the list of changed files.

**Product review.** When the slice changes what a user sees or can do (bug fixes and copy changes included), launch the `product-owner` subagent in the **same message** as the reviewer, with the same inputs, so they run in parallel. It runs even when the code review is skipped below; only a slice with no user-visible change skips it (`product: n/a — <reason>`). Its findings:
- **Important**: fix inside the slice, like the reviewer's.
- **Suggestion**: apply if cheap and inside the slice; otherwise list it under Decisions.
- **Question for the owner**: decide it yourself from precedent (owner preference 15) and record the decision, unless the answer would be costly to reverse (Escalate #1). Only then hold back the part it affects, ship the rest, and report the question.
- **RETHINK**: the slice is not committed. Report the verdict and the product owner's question to the user (in `batch-run`, the item is PARKED and stashed).
- **Record** notes go into `docs/product/` in this commit (§7). A backlog proposal gets a *Proposed <date>* entry in `docs/backlog.md` and a `proposed` row in `docs/product/priorities.md`.

**Skip the review** (commit says `review: n/a — <reason>`) only when the slice is one of:
- docs/screenshots only, with no new behavioral claim (recaptures, typo/caption fixes);
- test-only, adding or repairing tests without deleting, skipping or loosening an existing assertion;
- a small no-logic change: under ~30 changed lines of production code, only layout/spacing classes or copy, with no new branches, state, data flow or API calls. Not eligible: changes to color/contrast classes, visibility/opacity/hover/focus classes, `aria-*`/`role` attributes, or icon-only controls — those are the shapes behind the A11Y/UI checklist rules.

Always review anything touching auth, permissions, tenancy, the proxy/dispatch path, credentials or masking, migrations, a public Resource/DTO, the workflow itself (`.claude/`, `scripts/`, `.githooks/`, CI), or a constraint document agents load (`CLAUDE.md`, `*/CLAUDE.md`, `docs/rules/`, `docs/phase-*.md`) — however small. When in doubt, review. After the review:

- Fix every **Critical** and **Important** finding, re-run `scripts/verify.sh`.
- Re-launch the reviewer (and the product owner, for its Important findings) only if the fixes were non-trivial — at most 2 rounds; anything still open after that goes in the report as an open issue.
- Apply cheap Suggestions; list the rest under Decisions ("did not do X because…").
- A finding you disagree with: verify it against the code; if it's wrong, note why in Decisions — don't silently ignore it.

## 7. Docs

Run the `docs-sync` skill (CLAUDE.md Rule 11): README Feature Guide, `docs/handbook/`, phase DOD checkboxes, ADR if triggered, and `docs/product/` (a `features.md` line for a new capability, the `feedback.md` outcome for something the owner asked for, the product review's *Record* notes). If nothing user-visible changed, the commit says `Docs: none — <reason>`.

Prose is fixed in the slice; **visual-guide screenshots are not** — a now-stale screenshot is logged in `docs/stale-screenshots.md` and recaptured in one batch later (see `docs-sync`). Fix the caption/alt text in the slice if it has become false.

## 8. Commit

One commit per slice. Stage whole files. Message format (enforced by `.githooks/commit-msg` for agent commits):

```
<imperative summary, ≤72 chars>

<what changed and why, 1–4 lines>

Verification: verify.sh ✓ (<checks that ran>); live UI: <flows checked, themes> | n/a; review: <reviewer verdict, N findings fixed> | n/a — <skip reason per §6>; product: <verdict, N changes made> | n/a — <no user-visible change>
Decisions:
- <each non-obvious choice you made without asking, with the reason>  (or "- none")
Docs: <files updated> | none — <reason>

Co-Authored-By: …
```

Never `--no-verify` (the guard hook denies it) — if the hook fails, fix the cause. pre-commit checks the working tree, so if it fails **only** because of unstaged changes you didn't make (the user's in-progress work), don't touch or stash that work: stop and report it (Escalate #8). The guard ignores quoted strings and heredoc bodies, so a normal `git commit -m "$(cat <<'EOF' … EOF)"` may describe guarded commands; if it is ever still denied, write the message with the **Write tool** (not a Bash heredoc) and `git commit -F <file>`. Then `graphify update .`. Do not push, tag or bump versions unless the user asked for it in this session.

## 9. Report

Final reply per CLAUDE.md §4a.10 — per slice: what shipped (user-visible terms first), commit hash, verification + review outcome, decisions made, anything deferred or still failing.
