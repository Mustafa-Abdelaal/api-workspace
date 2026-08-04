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

## 7. Founder Live-Use Findings — Electron Desktop Session (Added 2026-08-02)

*(Context: unlike Tracks 1-6, these came from the founder's own hands-on session in the locally-run Electron build, not a scripted Playwright audit. Confirmed via direct code inspection + a standalone Node reproduction harness for the parser bug. Design decisions below (body-mode default, nested-extraction shape) were resolved with the founder directly — see inline "Confirmed:" notes — do not re-litigate them in a future session.)*

### 7.1 Native OS scrollbars render everywhere, unstyled (P1)

- **The app has no scrollbar theming anywhere** — every scrollable container (the `TabBar.tsx` tab strip's `overflow-x-auto`, and, per the founder's screenshot, at least one vertical window-edge scrollbar from a vertically-overflowing pane) falls back to the raw native Chromium scrollbar, which on the founder's platform renders as a thick gray bar with up/down arrow buttons — visibly out of place against the app's shadcn/Tailwind chrome.
- **Confirmed scope (founder's call): fix this app-wide, once** — this is one systemic "no scrollbar theming" gap, not two separate bugs, consistent with this doc's established precedent of fixing systemic patterns once rather than per-surface (see Track 1's flat-void fix).
- Fix: add one themed `::-webkit-scrollbar` rule set to `frontend/src/index.css` (the existing home for this theme's CSS custom properties — this is not "a new CSS file" per Rule #6, just an addition to the file that already owns global theme styling). Thin track (~6-8px), transparent/`bg-transparent` track, `bg-border` or `bg-muted-foreground/30` thumb, rounded, slightly darker on `:hover`. Apply globally (`html`/`body` or `*` selector) so it cascades to every scrollable container, including `TabBar.tsx`'s own `overflow-x-auto` — do not hand-roll a separate fix inside `TabBar.tsx`.
- Do not change any `overflow-hidden`/`overflow-auto` behavior — this is a pure visual reskin of the scrollbar chrome, not a layout change. Do not add a new dependency (no `tailwind-scrollbar` plugin) — plain CSS is sufficient and matches existing conventions.
- Verify in the actual Electron build (dev Electron target or `npm run electron:build`), not just the Vite browser preview — Electron's Chromium scrollbar rendering can differ from the OS browser Vite serves to in plain `npm run dev`.

### 7.2 cURL import: multi-line `--data-raw` JSON body sometimes not populating (P0 — investigation-first)

- **Audit finding: `parseCurl.ts`'s tokenizer/parser is not the bug, at least not for the exact string reported.** The founder's exact repro command (`curl --location '...' \` + 4×`--header` + multi-line `--data-raw '{...}'` with real newlines inside the single-quoted JSON) was run through a standalone Node harness replicating `tokenize()` and `parseCurl()` verbatim from `frontend/src/lib/parseCurl.ts` — it tokenizes and parses correctly: method `POST`, all 4 headers, and the full multi-line JSON body all come out intact. So whatever is causing an empty body in the live app is not reproducible from static analysis of this exact input string in isolation — it needs to be caught live.
- Next session's first step must be a **live repro in the running Electron app** (paste the exact failing curl, open devtools, inspect the `input` state / add a temporary `console.log(JSON.stringify(input))` right before `parseCurl(input)` is called in `CurlImportDialog.tsx`'s debounced-parse `useEffect`, lines 65-75) — compare the actual runtime string byte-for-byte against what's expected. Do not attempt a fix before this repro; the isolated test above proves the obvious hypothesis (tokenizer bug) is not it.
- Ranked candidate causes to check, in order:
  1. **Clipboard/paste normalization** — something between the OS clipboard and the `Textarea` (`CurlImportDialog.tsx:210`) altering characters before `parseCurl` runs: smart-quote autocorrect turning straight `'`/`"` into curly quotes (would break the tokenizer's quote-tracking, since it only matches literal `'`/`"`), or CRLF-vs-LF normalization interacting badly with the backslash-continuation logic in `tokenize()` (which only consumes a *single* `\n` **or** `\r` after a continuation backslash — a raw `\r\n` pair would leave one leftover character, though this alone shouldn't drop the body per the isolated test above).
  2. **A different curl format than what was pasted into chat** — most likely candidate: the real command was copied from a Windows tool using double-quoted `--data-raw "{\"identifier\":...}"` (escaped inner quotes) or `^` line-continuators (Windows `cmd.exe`-style "Copy as cURL (cmd)"). `tokenize()` has **zero handling for `^` continuation** — only backslash (`\`) — so a Windows-cmd-exported multi-line curl would silently mis-tokenize. If this is confirmed, add `^`-newline continuation handling to `tokenize()` alongside the existing `\` handling.
  3. **A debounce/state race** — the 300ms auto-parse timer (`CurlImportDialog.tsx:65-75`) getting superseded by a rapid paste-then-click-Create, leaving `parsed` stale or null at the moment `handleCreateEndpoint`/`handleRunOnly` reads it.
- Whatever the root cause turns out to be, add a regression test to `parseCurl.test.ts` (or wherever cURL parser tests live) with the founder's exact failing input as a fixture, so this can't silently regress again.
- **Root cause confirmed (live repro, this session):** candidate #1 — smart/curly quotes (`‘’`/`“”`) in place of straight `'`/`"` around a `--data-raw` argument. Reproduced live in the running app (Ctrl+Shift+U → Import cURL dialog): pasting the founder's repro shape with straight quotes populated the body correctly (matches the earlier isolated-harness result); the identical command with curly quotes around the `--data-raw` argument silently dropped the body to a garbage two-character fragment, because `tokenize()` only matches literal ASCII `'`/`"` for quote-tracking. This explains "sometimes" — it only triggers when the command was drafted/edited through something that applies smart-quote autocorrect (Notes, Word, some rich-text/chat clients) before being pasted into Postboy. Candidates #2 (Windows `cmd.exe` `^` continuation) and CRLF-vs-LF were both tested live and did **not** reproduce a failure — ruled out.
  - Fix applied: `frontend/src/lib/parseCurl.ts` — new `normalizeSmartQuotes()` converts `‘’` → `'` and `“” `→ `"` before `tokenize()` runs. Regression tests added to `parseCurl.test.ts` (curly-single-quote and curly-double-quote fixtures, both matching the founder's multi-line `--data-raw` shape).

### 7.3 Body tab defaults to Form mode unconditionally; fix a required-field inference gap (P1)

- **Confirmed with founder: Form is the default even when empty** (not conditional on whether a DTO already has fields) — a brand-new endpoint's Body tab opens showing an empty Form (key/value rows), and the user fills it in via the existing "Add Row" control; Raw stays one click away for anyone who wants to type/paste JSON directly.
- Change the hardcoded `'raw'` fallback to `'form'` in all three places that currently read `bodyModes[tabId] ?? 'raw'` — these must move together or the render/send/import paths will disagree about the tab's mode:
  - `frontend/src/features/request/components/BodyEditor.tsx:37` (what renders)
  - `frontend/src/hooks/useExecuteRequest.ts:53` (what gets serialized and sent)
  - `frontend/src/lib/store.ts:586`, inside `loadExampleIntoDraft` (`isFormMode` check — decides whether an incoming body string gets eagerly parsed into form rows)
- **Required follow-on fix — cURL import must seed form rows, not just raw `body`, now that Form is the default:**
  - `CurlImportDialog.tsx`'s `handleCreateEndpoint` → `loadExampleIntoDraft(endpoint.id, draftHeaders, parsed.body ?? '')` already triggers `loadExampleIntoDraft`'s existing JSON-body→rows parsing (`store.ts` lines 588-599) once that function's own `isFormMode` default is flipped per above — **no new code needed here**, this falls out of the default-flip for free.
  - `handleRunOnly`'s scratchpad path (`CurlImportDialog.tsx` lines 99-112) does **not** currently touch `formRows['scratchpad']` at all, only `replaceDraft`. This is a real gap that must be fixed explicitly: seed `formRows['scratchpad']` from `parsed.body` the same way `loadExampleIntoDraft` does (parse top-level JSON object keys into rows), otherwise "Run Only" curl imports will show stale or empty form rows under the new default — reproducing the same "body looks empty" complaint for a different reason.
- **The "smart create DTO from filled-in form fields" capability the founder asked for already exists** — do not rebuild it. `CreateDTOFromBodyDialog.tsx` + `inferFromFormRows.ts`, wired to `FormBodyEditor`'s "Save as Request Schema" button, already turns the current form rows into a DTO with inferred types. One concrete bug found in it:
  - `frontend/src/lib/inferFromFormRows.ts:22` hardcodes `required: false` for every inferred field, regardless of whether the entered value was non-null. This is inconsistent with the sibling raw-JSON-body path, `frontend/src/features/dtos/components/GenerateDTODialog.tsx:92`, which already does `required: !f.nullable`. **Fix: change line 22 to `required: !f.nullable`** — this alone is the "auto-detect required fields" behavior the founder asked for, and it makes the two DTO-generation paths (raw JSON vs. form rows) consistent with each other for the first time.
  - Numeric-vs-string type inference already follows best practice and needs **no change**: `inferFromFormRows.ts` line 13 already coerces any form value that parses cleanly via `Number(v)` into a numeric JS value before handing off to the shared `inferJsonTypes` (so `"42"` → `integer`, `"3.14"` → `number`, anything else → `string`) — this matches standard JSON-Schema-style inference and is the same logic path `GenerateDTODialog` uses for raw bodies. Known pre-existing caveat, not introduced by this fix and not blocking: a leading-zero numeric-looking string like `"0123"` (e.g. a phone number) will be misinferred as integer `123`, silently dropping the leading zero — worth a one-line code comment when touching this file, not worth a design change the founder didn't ask for.

### 7.4 Request Schema / Response Resource / Authentication summary cards: full click-to-edit parity (P1)

- Current state in `frontend/src/components/workspace/EndpointSummaryCard.tsx`:
  - **`AuthSummary` (lines 109-128) is already the reference bar** — fully clickable in both the configured and unconfigured state, `onClick={onNavigateToAuth}`, hover-underline, proper `aria-label`. No change needed here; match this pattern exactly for the other two.
  - **`DTOSummary` (lines 20-55) is clickable only in the empty state** (lines 46-52, "None defined — define in Contract →"). When a DTO already exists (lines 38-44) it renders as an inert `<span>` — the populated case, which is the common case once a project is underway, is not clickable. Gap.
  - **`ResourceSummary` (lines 59-97) is not clickable in either state** — both the populated branch (lines 78-91) and the "None linked" branch (line 93) are static text. Gap.
- Fix: make both cards clickable in every state, structurally matching `AuthSummary` (a `<button type="button">` wrapper around the whole card body, not just an inline link on part of the text).
- **Populated-state clicks must jump straight into editing that specific item**, not just switch to the Contract tab and leave the user to relocate it themselves — this is the bar this session's own prior commit (`a10d993`, "resource view/edit discoverability") already set, and it's exactly how `ResourcePanel.tsx`'s `ResourceRow` already behaves (`onOpen={() => setFieldManagerResource(resource)}` opens `ResourceFieldManager` pre-loaded for that exact resource). Reuse that same mechanism rather than inventing a new one.
- Concretely: `EndpointSummaryCardProps.onNavigateToContract` currently takes no arguments (`() => void`) — it only flips the workspace to the Contract tab. It needs to become target-aware, e.g.:
  ```ts
  onNavigateToContract: (target?: { type: 'dto' } | { type: 'resource'; resourceId: string }) => void
  ```
  Trace this prop up from `RequestPanel.tsx` (where it's currently threaded through to `BodyEditor`/`EndpointSummaryCard` as a no-arg callback) to wherever the Contract tab and `ResourcePanel` actually mount, and lift `ResourcePanel`'s `fieldManagerResource` state (or expose an imperative "open resource X" entry point) so a `{ type: 'resource', resourceId }` target can switch to Contract **and** open that resource's `ResourceFieldManager` in one action. For DTOSummary, the equivalent is opening whatever the Contract tab's DTO field editor is (find/confirm this component — it wasn't traced in this session).
- For the empty-DTO state, current tab-switch-only behavior is fine (nothing specific exists yet to jump into). For "None linked" `ResourceSummary` specifically, consider — as a nice-to-have, not required — jumping straight into `ExtractResourceDialog` instead of the Contract tab, if a response is already loaded on that tab (directly setting up the workflow in 7.5 below).

### 7.5 Extract Resource: multi-resource, nested extraction from a single response (P0 — new capability, largest item)

**Problem:** `ExtractResourceDialog.tsx` today only extracts *one flat resource* from the *top level* of a JSON response — nested objects and arrays are detected (`inferJsonTypes.ts`'s `skipped` list) but permanently greyed out with "Add them manually in the Contract tab," and there is no way to do that manually either, because **there is currently no data-model concept of "this field's shape is defined by another Resource."** `Resource.parent_id` (`backend/app/Models/Resource.php`) is a single-parent inheritance-style link between whole resources, not a per-field nesting relationship — it cannot represent "LoginResource has a `user` field shaped like UserResource, which itself has a `role` field shaped like RoleResource, plus a `permissions` field that's an array of PermissionResource."

**Confirmed with founder:** build this as a **single guided session** — one dialog flow where the user browses the entire response tree, extracts any object/array-of-objects branch into a named Resource (recursively, to arbitrary depth), and only submits everything once, rather than repeating today's single-resource dialog once per branch. Target shape (founder's own example, confirmed):

```
LoginResource
├─ token         string
├─ expires_at    string
├─ user   → UserResource
│   ├─ id       string
│   ├─ email    string
│   └─ role → RoleResource
│       ├─ id    string
│       └─ name  string
└─ permissions[] → PermissionResource
    ├─ id     string
    └─ action string
```

#### 7.5.1 Data model change (backend) — Done

See `docs/decisions/014-field-resource-id-nested-reference.md` for the accepted ADR.

- **New migration**: add a nullable `resource_id` column to `fields` (`backend/database/migrations/2026_05_26_000003_create_fields_table.php` is the original — add a new migration, do not edit the historical one). `$table->foreignUlid('resource_id')->nullable()->after(...)->constrained('resources')->nullOnDelete()` — check `docs/rules/laravel-12.md` for this project's established `after()`/`constrained()` migration ordering convention before writing it (Task Loading Matrix: "Migration or Model" row).
  - Semantics: when `Field.type === 'object'` and `resource_id` is set, the field's value shape is defined by that Resource's own field list. When `Field.type === 'array'` and `resource_id` is set, the field's value is an array whose items each match that Resource's field list. When `type` is `'array'`/`'object'` but `resource_id` is **null**, behavior is unchanged from today (opaque/untyped array or object) — this must stay backward compatible, since these enum values already exist in the DB even though hidden from the manual type-picker (`frontend/src/lib/constants.ts:44`, `NESTED_FIELD_TYPES`).
- `Field` model (`backend/app/Models/Field.php`): add `'resource_id'` to `$fillable`, add a `resource(): BelongsTo` relation (`belongsTo(Resource::class)`).
- `FieldResource` API resource (`backend/app/Http/Resources/FieldResource.php`): add `'resource_id' => $this->resource_id` to `toArray()` — additive only, per Rule #10, no existing keys change.
- `CreateFieldPayload`/`UpdateFieldPayload`/`Field` frontend types (`frontend/src/types/field.ts`) and the corresponding Form Request validation (find `StoreFieldRequest`/`UpdateFieldRequest` or equivalent — not traced this session) need `resource_id?: string | null` added, additive.
- Guard against self-reference / circular chains (A → B → A) at the service layer when a `resource_id` is assigned — out of scope to *design* a full cycle-detection system, but at minimum reject a field whose `resource_id` equals its own resource, or the resource that directly contains it, at creation time in `ResourceService`/`FieldService`.

#### 7.5.2 Extraction UI — rewrite `ExtractResourceDialog.tsx` into a tree walker — Done

- New tree-inference function (extend, don't replace, `inferJsonTypes.ts` — call it `inferJsonTree` or similar) that, unlike today's one-level `inferJsonTypes`, recurses: for a nested object, walk its own keys the same way; for an array, inspect the first element (or merge across a sample of elements — first element is simplest and consistent with this codebase's existing "keep it minimal" bias) and treat it as an array-of-object branch if that element is itself an object; arrays of scalars stay a single opaque `array` leaf like today (extracting a resource from an array only makes sense for arrays of objects).
- Replace the current flat field checklist with an expandable tree view (same visual/interaction language as the existing checklist rows — checkbox + key + type badge) where every object/array-of-object branch gets an inline **"Extract as Resource →"** action instead of being permanently greyed out.
- Interaction model: user drills into a branch, names it (reuse the existing `defaultName()`-style auto-naming, e.g. deriving `RoleResource` from the `role` key), picks which of *that branch's* fields to include (same select-all/select-none checklist UX already built), and confirms — this creates the Resource **immediately** (not just staged), using the existing `useCreateResourceWithFields` mutation. The user then continues browsing the tree; the just-created child Resource is now selectable to wire into whichever field led to it.
- **Creation order must go innermost-first (bottom-up)**: extract `RoleResource` before `UserResource` (since `UserResource`'s `role` field needs to reference the already-created `RoleResource`'s id), and extract `UserResource` and `PermissionResource` before the final root `LoginResource` submission. This falls out naturally if the UI requires drilling into a branch before it can be "wired in" — enforce it in the UI (a branch's "Extract as Resource" action is only available once any of *its own* nested branches have themselves been extracted or explicitly left opaque/skipped).
- Root-level "Create" action (renamed from today's single "Create" button) creates the top-level resource (`LoginResource`) with its scalar fields plus its object/array fields pre-wired with `resource_id` pointing at whatever child resources were extracted during the session. Any branch the user never drilled into stays exactly as opaque/skipped as it is today — this feature is additive, not a forced full-tree walk.
- No new backend endpoint is required for this — sequencing multiple existing `useCreateResourceWithFields` calls client-side (bottom-up) is sufficient and matches Rule #9 (no speculative abstractions like a new "extract whole tree in one transaction" endpoint) unless a future session finds partial-completion/abandonment (user closes mid-flow leaving orphan child resources) to be a real problem worth solving.

#### 7.5.3 Contract display & drift validation must understand nested resources — Done

- Wherever a Resource's field list is rendered as a contract/shape preview (the Contract tab's resource view — component not traced this session, find it before implementing) must show, for any field with `resource_id` set, the linked resource's name as a clickable nested reference (e.g. `role → RoleResource`) instead of just an `object`/`array` type badge — mirrors the founder's own ASCII tree above.
- `frontend/src/lib/driftValidator.ts` currently validates only one flat level (`typeMatches` for `type === 'object'`/`'array'` just checks JS `typeof`/`Array.isArray`, never inspects shape). For "Response matches contract" (`ContractHealthBadge` in `EndpointSummaryCard.tsx`) to stay meaningful once nested resources exist, `validateDrift`/`buildFieldChecklist` need to recurse: when a field has `resource_id` set, fetch that resource's own fields and validate the nested value (or each array item) against them recursively, prefixing violation keys with the parent path (e.g. `user.role.name`) so the checklist stays legible. This requires `useDriftValidation.ts` to have access to the full resource-id → fields map for the project, not just the one top-level resource it's given today — pre-fetch or recursively fetch via the existing `useFieldListForResource` pattern.
- This drift-validation recursion is real, non-trivial follow-on work — sequence it as its own explicit step after 7.5.1/7.5.2 land, not bundled silently into the same PR, so a partial implementation (extraction works, drift-checking doesn't yet understand nesting) is an acceptable, clearly-labeled intermediate state rather than a surprise gap.

---

## 🚧 Scope Boundaries

**In Scope:** All items above — the dark-theme palette fix, the systemic empty-space/void layout pattern, the New Project CTA disconnect, all five real bugs in Track 2 (unreachable Resources panel, Phase-3 jargon leak, Tab-loses-variable-value, checkbox hit-target, unmasked variable secrets), the Examples/zero-endpoint content-density items, the silent-restriction-communication banner, the first-run/registration friction items, the team-provisioning polish items, the pre-demo data hygiene action, and all five Track 7 items (app-wide scrollbar theming, the cURL `--data-raw` investigation, Body-tab default-to-Form + required-field inference fix, Request Schema/Response Resource click-to-edit parity, and multi-resource nested extraction).

**Out of Scope (explicitly not re-audited — see Phase 5.9–5.11):** Send button clipping, response panel double-tab-bar chrome, variables panel default width, base-URL/path overlap, per-endpoint History scoping, JSON expand/collapse, JSON validation line/column, body editor syntax highlighting, raw/pretty color parity, RTL input support, shortcuts panel gaps, Profile page layout — all spot-checked live during this audit and confirmed still holding. Do not re-litigate.

**Out of Scope (new, deferred):**
- **A full password-reset flow** — Track 4's "Forgot password" finding recommends a stopgap text note if a real flow can't land before the demo; building full self-service reset (token generation, expiry, email delivery) is a larger lift blocked on the same missing mail infrastructure noted in `docs/backlog.md`.
- **Actual email delivery for invites** — already tracked in `docs/backlog.md`; not reopened here.
- **A general secrets-management redesign** (vaulting, per-variable sensitivity flags, audit logging of reveals) — Track 2's unmasked-variable finding's fix is the same reveal-gate pattern already proven for the Authorization header, not a new secrets subsystem.
- **Concurrency/scenario-suite surfaces** — Phase 6, hard stop, per `CLAUDE.md`.
- **A full cycle-detection system for nested resource references** — Track 7.5's fix is a minimal direct-self-reference guard at creation time, not a general graph-cycle validator.
- **Re-syncing an already-extracted nested resource's shape against a later/changed response** — Track 7.5 covers first-time extraction only; if a nested API's shape later drifts, that's the existing drift-validation surface's job (once 7.5.3 lands), not a new "re-extract" flow.
- **A new "extract whole tree in one atomic transaction" backend endpoint** — Track 7.5.2 explicitly sequences multiple existing single-resource creation calls client-side instead; revisit only if partial-completion/abandonment turns out to be a real problem.
- **Manual object/array field creation with a resource-picker in the plain Contract-tab field editor** (`NewFieldRow`/`FieldRow`, `frontend/src/lib/constants.ts`'s `NESTED_FIELD_TYPES`) — the guided Extract-Resource tree walker (7.5.2) is the required v1 path for creating nested-resource fields; exposing `array`/`object` as manually-selectable types with their own resource-picker is a nice-to-have parity item, not required for this track.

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
- [x] Every scrollable container (tab strip, and any vertically-overflowing pane) uses the app's themed scrollbar instead of the unstyled native OS/Chromium scrollbar, verified in the actual Electron build (manually verified by founder, 2026-08-04)
- [x] The founder's exact `--data-raw` multi-line cURL repro has been reproduced live, root-caused, fixed, and locked in as a regression test fixture
- [x] Body tab defaults to Form mode unconditionally (including on a fresh, DTO-less endpoint); cURL import (both "Create Endpoint" and "Run Only" paths) populates form rows immediately under the new default; `inferFromFormRows.ts` infers `required` from `!nullable` instead of hardcoding `false`
- [x] Request Schema and Response Resource summary cards are clickable in every state (populated and empty), each jumping straight into that specific item's editor — matching the existing Authentication card's click-to-edit pattern, not just switching to the Contract tab
- [x] A field can reference another Resource (`resource_id`, single or array-of) — see ADR `docs/decisions/014-field-resource-id-nested-reference.md`
- [x] The Extract-Resource flow supports browsing a full response tree and extracting multiple nested resources in one guided session (bottom-up creation order)
- [x] The Contract view renders nested resource links instead of bare `object`/`array` badges, and drift validation understands nested resource shapes (Track 7.5.3)
- [x] Code Quality: `npm run lint`, `npx tsc -b --force`, `vitest run` all pass; `docker compose exec app php artisan test` passes; no violations of `docs/rules/postman-ui.md` color semantics or `docs/rules/frontend.md` state-ownership tiers; no speculative abstractions introduced beyond what each fix needs
