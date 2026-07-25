# Phase 5.12 — Commercial Polish & Pre-Demo UX Audit

## Milestone Goal

Phases 5.9–5.11 fixed legibility, trust-boundary, and power-user ergonomics bugs. None of them asked the question this phase asks: **does this look and feel like something people pay for?** The founder's own read, ahead of a live demo: the app still has "the local project feel" rather than a mature commercial product (Postman/Linear/Stripe-tier polish).

This phase is a full, evidence-based journey audit — not a redesign. Three sequential Playwright passes drove the live app end-to-end as four different people would actually experience it: a brand-new signup, an owner living in the contract/request workspace all day, and a newly-provisioned restricted-role teammate. The findings below are a mix of genuine visual-maturity gaps, a handful of real functional/security bugs the audit surfaced along the way, and a few pre-demo data-hygiene items that are not code changes at all.

**When Phase 5.12 closes:** the default (dark) theme has an actual brand identity instead of an unmodified zero-chroma shadcn gray preset; the single most important first action in the app (New Project) visibly responds to being clicked; every reachable UI surface is actually reachable (no unreachable sidebar sections); no internal roadmap jargon leaks into user-facing copy; typing a value and pressing Tab never silently discards it; a restricted-role teammate is told *why* a control is missing, not just denied it silently; and no secret-shaped variable value is shown unmasked to a role that can't edit it.

---

## 🔬 Audit Evidence (how these findings were produced)

Three sequential live Playwright walkthroughs of the running app (`localhost:5174` frontend, `localhost:8010` backend), each a distinct persona/journey, cross-referenced against source (file:line) where feasible — matching the verification bar set by Phase 5.9–5.11's audit passes:

1. **Fresh registrant** — registration, first-run zero-project empty state, project creation, zero-endpoint empty state. Screenshots at 1440×900, 1024×768, 375px, and the app's documented 900px minimum, both themes.
2. **Project owner living in the workspace** (`test@example.com`, seeded owner of `RX` and `Second Project`) — endpoint creation, DTO/Resource contract authoring, live request execution against a real external API, request-body editing, Endpoint Examples, Variables/Environments.
3. **Team provisioning + restricted role + site admin** — owner provisions a new teammate by name+email (the Track C temp-password mechanism), that teammate's forced activation flow, a `frontend`-role member's actual restricted experience across every gated surface, and the `/admin/users` site-admin panel.

Findings are additive to, not a repeat of, Phase 5.9–5.11 — items already fixed in those phases were spot-checked live and confirmed still holding (noted inline where relevant) rather than re-litigated.

---

## 1. Visual Identity — the Root Cause of "Feels Like a Local Project" (P0)

- [x] **Dark mode's entire base palette is an unmodified, zero-chroma shadcn gray preset.** Confirmed in `frontend/src/index.css` (lines 91-123): `--background`, `--card`, `--primary`, `--secondary`, `--muted`, `--accent` are all `oklch(X 0 0)` — literally zero chroma, i.e. pure gray with no hue at all. Light mode, by contrast, has a faint blue-slate identity (`--sidebar: oklch(0.92 0.018 247)`). Since **dark is the default theme**, the version of the app most people see first has no brand color anywhere except the blue Send button and method-color badges. This is the single most concrete, fixable explanation for the "local project" complaint driving this phase.
  - Fix: give dark mode's `--background`/`--sidebar`/`--card` a very slight cool hue (e.g. chroma 0.01–0.02 at the same 247 hue light mode already uses) instead of pure `0 0` gray. A restrained, near-invisible tint — not a redesign.
- [x] **Systemic "flat void" layout pattern across every low-content first-run screen.** Confirmed on: the login page (a ~340px card centered in ~300px of unbroken flat black above/below at 1440×900), the zero-project empty state (feature cards occupy ~25% of the viewport, the rest is flat background, reproduced at 1440×900 and 1024×768), the `/activate-password` screen (same ~360px-card-in-a-void pattern), the Contract tab, and the Examples tab (a single bare text row followed by ~500–700px of flat empty space). None of these screens use a gradient, texture, split-panel layout, or content-filling composition — every one reads as an unfinished placeholder rather than a considered minimal design.
  - Fix: this is one systemic pattern, fix it once, apply everywhere it appears. Add a subtle radial gradient/grain texture behind low-content panels, or move auth-style screens to a split-panel layout (brand panel + form panel, Linear/Vercel-style). For populated-but-sparse lists (Examples), see Track 3 below instead — that's a content-density fix, not a background-texture fix.
- [x] **"New Project" — the single most important first action in the app — has no visible, spatially-connected response to being clicked.** Clicking the primary "New Project" button in the empty-state main pane does not open a modal or scroll/highlight anything — it silently spawns a bare ~20px-tall text input in the sidebar's "PROJECTS" header, physically disconnected from where the user clicked (top-left corner vs. center-of-screen), with no animation or highlight linking the two. A first-time user has no reason to notice a tiny unstyled input appeared elsewhere.
  - Fix: either open a real modal (the existing "New Resource" modal is a well-executed reference for this exact pattern — proper `Dialog`, clear labels, realistic placeholders, disabled-until-valid submit), or, if staying inline for density, auto-scroll the sidebar input into view and briefly highlight/flash it.

---

## 2. Real Bugs Surfaced During the Audit (not aesthetic — fix regardless of demo timing)

- [x] **Sidebar "Resources" section (and its only creation control) is completely unreachable when the Endpoints tree is short.** Root cause confirmed via computed styles: the Projects/Endpoints tree wrapper (`div.flex-1.overflow-y-auto`) has `flex-grow: 1` and unconditionally expands to consume the entire remaining sidebar height regardless of content, pushing the sibling "Resources" section to or past the bottom edge. The `<aside>` ancestor has `overflow: hidden` (confirmed via `getComputedStyle`), not `auto`/`scroll` — there is no scrollbar and no wheel-scroll path to reach it. Reproducible in any fresh/small project. A real user cannot create a Resource from the sidebar until enough endpoints happen to exist to leave room.
  - Fix: give the Projects/Endpoints tree wrapper `min-h-0` and a content-based cap, or change the outer `<aside>` from `overflow-hidden` to `overflow-y-auto` (or wrap both sections in one shared scroll container).
- [x] **Field-type dropdown leaks raw internal roadmap labels — `"array (Phase 3)"` / `"object (Phase 3)"` — into user-facing product UI.** Confirmed live: these are genuinely disabled options (clicking fails after repeated attempts — "intercepts pointer events"), and the literal string `"(Phase 3)"` renders as-is. No customer knows what "Phase 3" means; it's a direct internal-planning leak into a paying-customer-facing surface. Trivial fix, high demo-visibility (it's on the path of authoring any Request DTO).
  - Fix: hide unavailable types from the dropdown entirely until implemented, or relabel as "Coming soon" with no parenthetical.
- [x] **Variable-value input in the Environments/Variables panel silently discards typed input when the user presses Tab to advance.** Reproduced: typing a value into a variable's value field and pressing Tab (the standard keyboard-driven way to move between a name field and its adjacent value field) reverts the field to empty; clicking elsewhere instead of tabbing persists the value correctly. This is a real, easily-triggered data-loss bug on a core, frequently-used flow.
  - Fix: investigate the value input's blur/commit handler — likely a race between the Tab keydown moving focus to the adjacent "Remove variable" (×) button and an `onBlur` save handler that doesn't fire consistently on Tab-driven blur. Verify with both `page.keyboard.press('Tab')` and `.click()` elsewhere as regression cases.
- [x] **New-field "req"/"null" checkboxes (Contract tab field editor) have an off-viewport/unreachable native hit-target.** The visually-hidden native `<input>` under the shadcn `Checkbox` isn't positioned under its visible custom box — only clicking the adjacent text label works; a direct click on the checkbox itself times out ("element is outside of the viewport"). A real accessibility/interaction bug in the shared `Checkbox` composition, not just this call site.
  - Root cause (confirmed by inspecting rendered DOM): Base UI's `Checkbox` puts a caller-supplied `id` on its internal hidden native `<input>` (position: fixed, 1×1px, clipped), not on the visible interactive `role="checkbox"` span — a sibling `<Label htmlFor>` pointing at that `id` natively associates with the hidden input, so anything locating the checkbox by that `id`/label resolves to the wrong, non-actionable element. Not a missing `absolute inset-0`.
  - Fix applied: at both call sites (`NewFieldRow.tsx`, `FieldRow.tsx`), dropped the `id`/`htmlFor` pairing in favor of `aria-labelledby` on the `Checkbox` plus an explicit `onClick` on the `Label` (preserves label-click-to-toggle UX and correct a11y naming without touching the shared primitive's internals).
- [x] **Project/Environment variable values render in full, unmasked plaintext to restricted (`frontend`/`qa`) roles — including a variable literally named `admin_access_token`.** Confirmed live logged in as a `frontend`-role member: the value is fully visible on load, no reveal-gate, no interaction required — inconsistent with the app's own established pattern one screen over, where the Run tab's Authorization header value requires an explicit "Click to reveal" before showing `Bearer ••••••••`. The permission matrix's stated intent (`docs/rules/architecture.md`: frontend/qa "cannot mutate... environments, or variables") is about *write* access; this is an unmitigated *read* exposure of what looks like a live admin credential to the exact role this feature is meant to restrict.
  - Fix: apply the same reveal-gate pattern already used for the Authorization header to Project/Environment variable values for frontend/qa roles — or, more robustly, to any role for variable names matching common secret patterns (`token`, `key`, `secret`, `password`).
  - Severity note: treated as P0 alongside the Track 1 items — this is a trust/security-adjacent inconsistency with the app's own precedent, not merely cosmetic.

---

## 3. Workspace Content-Density Polish (P1)

- [x] **Examples tab's populated state is a bare, cardless text row despite its own creation modal being genuinely polished.** After using the well-built "Save as Example" modal (clean centered dialog, blur backdrop, disabled-until-valid Save), the resulting list entry is a single row — name left, status code right, no border, no background, no icon, no timestamp, no method/path summary — followed by ~500px of flat empty space. The modal proves the component library can do this well; the list it feeds into doesn't match that bar.
  - Fix: give each Examples row a subtle card/row treatment (border or `bg-muted/10` on hover, matching the endpoint sidebar row style) and surface method + a relative timestamp, not just name + status.
- [x] **Zero-endpoint empty state is barer than the zero-project empty state Phase 5.10 Track E already fixed — the same anti-pattern, one level down, never applied.** The "no endpoint open" state is a bare globe icon + "Select an endpoint or create one with +" — no explanation of what an endpoint is, no primary CTA in the pane body. Source: `frontend/src/pages/WorkspacePage.tsx` (`EmptyState`, `hasProject` branch, ~lines 38-46). The app teaches what it is at the project level, then stops teaching exactly where the least-familiar concepts (endpoint, DTO, Resource) most need explanation.
  - Fix: reuse the same `FeatureCard` pattern already built for the project-level empty state, with endpoint-specific copy, plus a real "New Endpoint" button in the pane body.
- [x] **Restricted-role read-only surfaces communicate their restriction silently — no lock icon, tooltip, or banner, anywhere.** Confirmed logged in as a `frontend`-role member: the Contract tab renders fully read-only (no "Add Field," no field edit/delete icons, no Resource picker) with zero on-screen indication this is a *permission* boundary rather than a missing feature or a bug. Contrast with the bar this product should be measured against (Notion/Linear/Figma): those tools are explicit and deliberate about permission boundaries, never just silently absent controls.
  - Fix: one small, shared, reusable banner/caption component ("You have view-only access to this project's contracts. Ask an owner or backend developer to make changes.") applied once across every gated read-only surface (Contract tab, Environments/Variables edit controls, Headers/Auth tabs) — not a per-surface bespoke treatment.

---

## 4. First-Run & Onboarding Friction (P1/P2)

- [x] **No "Forgot password" link or flow anywhere** (confirmed absent in `frontend/src/pages/LoginPage.tsx` and live). Every commercial SaaS product has self-service reset; its total absence signals an internal tool. *(P1 — if a full reset flow can't land before the demo, at minimum add a text note: "Contact your admin to reset your password.")*
- [x] **Registration form has zero client-side validation** (`noValidate` is set; "required"/8-char-minimum errors are discovered only via a live 422 round-trip). No inline hint (e.g. a "min 8 characters" caption) is shown before submit. *(P1 — add a static helper caption under Password and basic required-field checks before submit.)*
- [x] **No trust signals on registration** — no terms/privacy links, no password-strength meter, no live email-format validation; the form is 4 bare fields + one button. *(P2 — a low-cost "By creating an account you agree to [Terms]" line, even with stub links for the demo, closes most of this gap.)*
- [x] **Successful registration drops the user into the empty workspace with zero acknowledgment** — no welcome toast, nothing distinguishing "you just joined" from "you just refreshed the page." *(P2 — a one-time success toast, e.g. "Welcome, {name} — let's create your first project," is a cheap fix.)*
- [ ] **(Informational, verify intent before changing)** Project creation collects only a name — no base URL, no next-step guidance. This may be intentional per the product's stated density-first philosophy (`docs/product-vision.md`); flagged only because a first-time user gets no guidance on what to do immediately after naming a project.

---

## 5. Team Provisioning Polish (P1/P2)

*(Context: there is deliberately no outbound email for invites — see `docs/backlog.md`'s "Email Delivery for Team Invites" entry. The owner provisions a real account with a system-generated temp password and hands it off out-of-band. The audit found this mechanism itself is well-designed and honestly framed — see positives below — the gaps are in the surrounding details.)*

- [x] **Revealed temp-password text is legibility-ambiguous at its current size/kerning.** Confirmed by direct misreading during the audit: `W` was read as `ll` and `f` as `F` in a real revealed password (actual `uw}wWKPn|MA4kfE]`). For a field whose entire purpose is manual transcription/handoff of a credential, this is a real (if minor) risk — a mistyped character here is a "my temp password doesn't work" support ticket. *(P1 — add letter-spacing, or chunk the display, e.g. `uw}w-WKPn-|MA4-kfE]`.)*
- [x] **Activation flow asks for the temporary password a second time, immediately after it was just used to log in.** Reuses the existing change-password form per the Track C design (intentional, not a bug) but reads to the user as "type the same thing twice in a row" on their very first authenticated action. *(P2 — low priority; consider pre-filling/hiding the temp-password field since the session already proves it, or relabel to make the repetition read as a deliberate confirmation step.)*

**Positive findings worth explicitly protecting** (do not regress these while fixing the above): the "No existing account for `{email}` — provision one with a generated temporary password" invite-new-member copy, the Pending-member row treatment (masked password + show/copy icons, purple role label, Cancel invite), and the activation screen's proactive "You won't be able to use the rest of the app until you do" copy are all genuinely well-executed, honest UX — closer to a deliberate feature than a workaround. Use this copy voice as the reference bar when writing the Track 3 restriction-banner copy above.

---

## 6. Pre-Demo Data Hygiene (P0 — not a code change)

- [x] **`/admin/users` holds 341 rows, the overwhelming majority auto-generated e2e-fixture accounts** (`User MQV3SDY9`, `e2e.1782488765601.0k2qv@test.local`, etc.) — a full-page render is ~17,300px tall. The Phase 5.10 Track D client-side filter makes the data *navigable*, but does nothing about the first impression of scrolling a "wall of synthetic junk data" if this screen is opened live during the demo without already knowing to filter — one of the most concrete, avoidable "this is a dev environment" tells in the whole app.
  - Fix (operational, not code): clear/reseed the dev database's e2e fixture rows before the demo, or add an `e2e`-source flag hidden from the admin table by default if the fixtures must persist for test infra.

---

## 🚧 Scope Boundaries

**In Scope:** All items above — the dark-theme palette fix, the systemic empty-space/void layout pattern, the New Project CTA disconnect, all five real bugs in Track 2 (unreachable Resources panel, Phase-3 jargon leak, Tab-loses-variable-value, checkbox hit-target, unmasked variable secrets), the Examples/zero-endpoint content-density items, the silent-restriction-communication banner, the first-run/registration friction items, the team-provisioning polish items, and the pre-demo data hygiene action.

**Out of Scope (explicitly not re-audited — see Phase 5.9–5.11):** Send button clipping, response panel double-tab-bar chrome, variables panel default width, base-URL/path overlap, per-endpoint History scoping, JSON expand/collapse, JSON validation line/column, body editor syntax highlighting, raw/pretty color parity, RTL input support, shortcuts panel gaps, Profile page layout — all spot-checked live during this audit and confirmed still holding. Do not re-litigate.

**Out of Scope (new, deferred):**
- **A full password-reset flow** — Track 4's "Forgot password" finding recommends a stopgap text note if a real flow can't land before the demo; building full self-service reset (token generation, expiry, email delivery) is a larger lift blocked on the same missing mail infrastructure noted in `docs/backlog.md`.
- **Actual email delivery for invites** — already tracked in `docs/backlog.md`; not reopened here.
- **A general secrets-management redesign** (vaulting, per-variable sensitivity flags, audit logging of reveals) — Track 2's unmasked-variable finding's fix is the same reveal-gate pattern already proven for the Authorization header, not a new secrets subsystem.
- **Concurrency/scenario-suite surfaces** — Phase 6, hard stop, per `CLAUDE.md`.

---

## 🎯 Phase 5.12 Definition of Done

- [x] Dark mode's base palette (`--background`/`--sidebar`/`--card`) carries a deliberate, restrained hue instead of unmodified zero-chroma gray
- [x] The systemic flat-void layout pattern is addressed at least on the highest-traffic screens (login, zero-project empty state, zero-endpoint empty state)
- [x] Clicking "New Project" produces a visible, spatially-connected response (modal or scroll+highlight)
- [x] Sidebar "Resources" section is reachable in every project state, including a fresh project with a short Endpoints tree
- [x] No internal roadmap labels (`"(Phase 3)"` or equivalent) render in user-facing UI
- [x] Variable-value inputs in the Environments/Variables panel never silently discard input on Tab
- [x] The Contract tab's "req"/"null" checkboxes are clickable on their full visible hit area, not label-text-only
- [x] Project/Environment variable values are reveal-gated for restricted roles (or for secret-shaped names), matching the existing Authorization-header precedent
- [x] Examples tab's populated list uses a card/row treatment consistent with the rest of the app, not a bare text row
- [x] Zero-endpoint empty state matches the zero-project empty state's guided-CTA treatment
- [x] Restricted-role read-only surfaces (Contract tab at minimum) show a shared "why you can't edit this" caption, not silent control omission
- [x] Login/registration have a documented decision on Forgot Password (either a real flow or an explicit stopgap message) and registration shows inline validation hints before submit
- [x] Revealed temp-password text uses letter-spacing or chunked formatting for legibility
- [x] Dev database's e2e-fixture rows are cleared/reseeded or hidden from `/admin/users` by default ahead of any live demo
- [ ] Code Quality: `npm run lint`, `npx tsc -b --force`, `vitest run` all pass; `docker compose exec app php artisan test` passes; no violations of `docs/rules/postman-ui.md` color semantics or `docs/rules/frontend.md` state-ownership tiers; no speculative abstractions introduced beyond what each fix needs
