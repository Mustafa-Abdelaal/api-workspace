---
name: new-feature
description: Kicks off a new feature branch in this iSupply Laravel 13 + Inertia + React modular monolith — loads the architecture and PR-review-rules skills, skims a reference CRUD pair, runs the pre-push checklist, and plans the branch. Invoke with /new-feature, or use this whenever the user says they are starting a new feature, branch, user story, or Azure work item in this repo, even if they don't type the command.
---

# New Feature Branch — Session Start

We're starting a new feature branch. Do this groundwork before touching any code.

## Working principles (apply throughout the branch)

These bias toward caution over speed. For trivial tasks, use judgment.

**1. Think before coding — don't assume, don't hide confusion, surface tradeoffs.**
Before implementing: state your assumptions explicitly, and if uncertain, ask. If multiple interpretations
exist, present them — don't pick silently. If a simpler approach exists, say so and push back when warranted.
If something is unclear, stop, name what's confusing, and ask.

**2. Simplicity first — minimum code that solves the problem, nothing speculative.**
No features beyond what was asked. No abstractions for single-use code. No "flexibility" or "configurability"
that wasn't requested. No error handling for impossible scenarios. If you write 200 lines and it could be 50,
rewrite it. Ask: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

**3. Surgical changes — touch only what you must, clean up only your own mess.**
When editing existing code: don't "improve" adjacent code, comments, or formatting; don't refactor things that
aren't broken; match existing style even if you'd do it differently; if you notice unrelated dead code, mention
it — don't delete it. When your changes create orphans, remove imports/variables/functions that YOUR changes
made unused, but don't remove pre-existing dead code unless asked. The test: every changed line should trace
directly to the request.

**4. Goal-driven execution — define success criteria, loop until verified.**
Transform tasks into verifiable goals: "add validation" → "write tests for invalid inputs, then make them
pass"; "fix the bug" → "write a test that reproduces it, then make it pass"; "refactor X" → "ensure tests pass
before and after". For multi-step tasks, state a brief plan as `step → verify: check` lines. Strong success
criteria let you loop independently; weak criteria ("make it work") force constant clarification.

**5. Reuse before you build — search for an existing implementation before writing a new one.**
Before adding a function, helper, service method, filter, trait, or component, search the codebase for one
that already does the job (grep/glob the verb and the noun, scan the relevant service / helper / trait /
Filters dir). If one exists, call or extend it — don't write a parallel implementation. If an existing one is
close but not exact, prefer adjusting the call site or adding a small parameter over duplicating logic. Only
introduce a new implementation when nothing suitable exists, and say so when you do.

These are working if: fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and
clarifying questions come before implementation rather than after mistakes.

## 0. The story this branch will work on

The story is whatever the user passed after `/new-feature` (or described in their message). If no story was
provided, ask for the user story / Azure work item first — do not create the branch until you have it.

## 1. Read these skill files in full, in this order

- `.claude/skills/isupply-coding-style-and-structure/SKILL.md`   (architectural rules — how we build)
- `.claude/skills/isupply-pr-review-rules/SKILL.md`              (hard rules from prior PR reviews — the do-not-repeat list, block-prefixed IDs L1–TS5)
- `.claude/skills/project-simple-crud/SKILL.md`                  (CRUD scaffolding template)
- `.claude/skills/scout-development/SKILL.md`                    (Meilisearch via Scout)
- `.claude/skills/laravel-permission-development/SKILL.md`       (spatie permissions)
- `.claude/skills/inertia-react-development/SKILL.md`            (Inertia + React patterns)
- `.claude/skills/translatable-development/SKILL.md`             (only if translatable model columns are involved)

The user-level skill `metronic` auto-loads for UI work and must drive Blade/JSX class names.

## 2. Skim a recent CRUD pair to lock in the codebase pattern

- `app/Http/Controllers/RoleController.php` + `app/Services/CrudServices/RoleService.php`
- `app/Http/Controllers/AdminUserController.php` + `app/Services/CrudServices/AdminUserService.php`  (post round-2 review — created_by + single-fetch delete)
- `app/Http/Controllers/ManufacturerController.php` + `app/Services/CrudServices/ManufacturerService.php`  (catalog edit-only + API Resource wrap + clickable counts + permission matrix tests — post PR #14248 round-2)
- `app/Http/Controllers/ProductController.php` + `app/Services/CrudServices/ProductService.php`  (per-field Filter pipeline + partial-DTO update + selective eager-load — post PR #14248 round-2)
- `app/DataTransferObjects/Role/RoleDTO.php` + `app/DataTransferObjects/AdminUser/AdminUserDTO.php` + `app/DataTransferObjects/Product/ProductDTO.php`  (full-sync-shape DTO with nullable subset)
- `app/Http/Resources/Catalog/` whole folder  (abstract RelatedCatalogResource base + per-model RelatedManufacturerResource/RelatedUnitResource + per-entity ProductResource/ManufacturerResource/etc.)
- `resources/js/Pages/AdminUsers/*.jsx` + `resources/js/Pages/Manufacturers/*.jsx` + `resources/js/Components/StatusSelect.jsx` + `resources/js/hooks/usePermissions.js`  (frontend reference)
- `resources/js/Pages/Catalog/Partials/SimpleCatalogIndex.jsx` + `SimpleCatalogForm.jsx`  (translatable name inputs, row id + created_at column, clickable count Links)
- `tests/Traits/SetupAdmins.php` + `tests/Feature/ManufacturerControllerTest.php`  (4-actor permission matrix + assertDatabaseHas JSON-path)

## 3. Hard rules from prior PR reviews — do NOT break these

You read these in step 1 (`.claude/skills/isupply-pr-review-rules/SKILL.md`). That skill is the single source
of truth — do not restate the rules here, just comply. They're grouped into thematic blocks, each rule
carrying a stable block-prefixed ID (L1, D1, Q1, …). The final-audit table in section 6 lists a pass/fail per
rule ID defined there.

Before writing anything in a covered area — controllers, services, DTOs, API Resources, filters, migrations,
routes, Inertia/React pages, i18n, tests — re-check the relevant block in that skill. If a review comment on
this branch ever surfaces a new lesson, append it to that skill (template at the bottom of the file), never
inline here.

## 4. Commit / PR hygiene

- NO `Co-Authored-By: Claude` trailer in commits or PR footers.
- Don't PATCH Azure DevOps PR threads to "fixed" — push the fix and let the tech lead resolve.
- Conventional Commit subject ≤ 50 chars (skill `caveman-commit` if compressing).
- Group fixes into small, themed commits when responding to PR review — easier per-thread linking. Pattern
  from PR #14248: `chore(models): …`, `refactor(catalog): DTOs …`, `refactor(catalog): API Resources …`,
  `feat(catalog): frontend polish …`, `test(catalog): permission matrix …`.

## 5. Local verification before every push (must all be green)

- `vendor/bin/sail bin pint --dirty`                       (formatter)
- `vendor/bin/sail bin phpstan analyse --memory-limit=2G`  (Larastan level 5)
- `vendor/bin/sail artisan test --compact`                 (full suite — including the 4-actor permission matrix for every new controller)
- `vendor/bin/sail npm run build`                          (Vite SSR build — i18n Vite plugin must regenerate lang/*.json)
- `vendor/bin/sail artisan migrate:fresh --env=testing`    (sanity-check any new/changed migration before push)

Don't expand `phpstan.baseline.neon` — fix new errors at source.

## 6. Final audit

When you finish, audit the branch against the rule IDs in `isupply-pr-review-rules`. Use the audit-table
template at the bottom of that skill (it enumerates every block, L through TS), mark each ID
`✅ pass` / `n/a` / `⚠️ deviation` / `❌ violation`, and explicitly call out any deviation with a
justification — same format as the previous branch's plan in `~/.claude/plans/<previous-branch>.md`.

---

Acknowledge the rules above, then ask one clarifying question if the story is ambiguous, otherwise create the
branch off `main` named `features/<slug>` and brainstorm the plan.