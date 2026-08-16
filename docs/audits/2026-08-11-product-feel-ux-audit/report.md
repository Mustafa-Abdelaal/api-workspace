# Postboy — Full Product Feel, UX Architecture & UI Polish Audit

**Date:** 2026-08-11
**Scope:** Whole-product UX/design-system audit — contract-first identity, primary workflow (Project → Endpoint → Contract → Request → Send → Response → Validate → Iterate), request runner, response/drift viewer, workspace IA, resizability, responsiveness, design-system consistency, accessibility, keyboard UX, benchmark against Postman-class tools.
**Method:** Live Playwright session against the running dev stack (`docker compose up` backend on `:8010`, Vite frontend on `:5174`), signed in as the seeded `test@example.com` account, which owns real multi-endpoint projects (TaskFlow Management API, E-Commerce Platform API, Race Verification) with populated contracts, resources, and a scenario suite. A new "Audit Live Test" project was created and pointed at the real running backend (`http://localhost:8010/api`) to exercise a genuine end-to-end send → 422 → 200 → history → variables cycle, since the seeded demo projects point at a fictional external host (`api.taskflow.dev`) with no real backend behind it. Findings are grounded in DOM/accessibility-tree snapshots, bounding-box/`elementFromPoint` proof for layout claims, and source inspection (`frontend/src/...`) for root cause — not visual impression alone.
**Also published as an interactive artifact:** https://claude.ai/code/artifact/4880415b-3ea7-4450-b64a-e6f8ca804834 — this file is the durable, repo-committed copy per `CLAUDE.md` §10.

**Findings this pass: 3 P0, 3 P1, 4 P2 — with what's working well noted throughout each relevant section, because the product is materially stronger than a first-glance "prototype" label would suggest.**

---

## 1. Executive Verdict

### Product maturity: **Early product**, trending toward **Solid product**

This is not a student project and not a Postman skin. The contract views, response viewer, history, keyboard shortcut reference, and Form-First editors show real, deliberate product design — someone made specific, defensible calls about information hierarchy (required/nullable dots, field-type colors, the three-pillar EndpointSummaryCard) and stuck to them consistently across screens. What holds it back from "Solid product" is a small number of concrete defects that a user hits **immediately and unavoidably** on the very first thing they'd do — open an existing endpoint and click Send — plus one genuine responsive-layout break in a completely ordinary window size. These are fixable in isolation; they don't require rearchitecting anything.

### Scores (evidence-tied, not vibes)

| Dimension | Score | Why |
|---|---|---|
| Visual polish | 7/10 | Dense, consistent monospace/color system; type-color + required/nullable semantics in Contract tables are genuinely nice. Docked by the truncation-with-no-ellipsis and off-screen-button failures found under real width constraints. |
| Interaction quality | 7/10 | Send/history/tab-dot/keyboard-shortcut feedback is tight and well-labeled (`aria-label="Last response status 200"`, `"Request failed"` on the tab itself). Docked for the Send-button-becomes-unclickable bug and the silent path-parameter failure. |
| Workspace ergonomics | 6/10 | Resizable sidebar and Variables panel exist and work at comfortable widths; nothing degrades gracefully below ~1050px. |
| Responsiveness | 4/10 | Confirmed, reproducible failure: primary Send action becomes physically unclickable at 900px with the Variables panel open (Finding P0-1). No viewport tested below 900px was materially different in kind, only degree. |
| Consistency | 7/10 | One shared bug (duplicate default headers) appears identically in two independent surfaces (single-request Headers tab, Scenario Suite step editor) — proof the underlying data/render path is shared and consistent, just wrong. Base UI Select's a11y leak is also consistent — badly, everywhere. |
| Accessibility | 6/10 | Real, above-checklist attention exists (dot-status `aria-label`s, "Required field"/"Nullable field" labels on contract tables, labelled tablists per `docs/rules/postman-ui.md`'s own multi-toggle convention). Docked for the site-wide hidden-`<select>` a11y-tree leak. |
| Contract-first UX clarity | 7/10 | The three-pillar EndpointSummaryCard, "Save as Resource"/"Extract as Resource" nudges on a live response, and the field-level required/nullable/type table are the strongest, most differentiated parts of the whole product. Docked because Contract Health — the product's own stated "strongest differentiator" — is invisible until a response exists in that tab's session (Finding P1-1). |
| **Overall product feel** | **6.5/10** | A genuinely promising, well-considered product whose primary-workflow trust is undercut by launch-blocking bugs in the exact path every new user takes first. |

---

## 2. Product Identity Verdict

**Does this feel like a Contract-First API Workspace?** Mostly yes, and it is the product's clearest strength. The EndpointSummaryCard's three-pillar strip (Request Schema · Response Resource · Authentication) is visible the instant an endpoint tab opens, in the Run view, exactly as `docs/product-vision.md`'s "Run = Discovery, Contract = Editing" principle demands. The Response viewer actively closes the loop — after a live 200, it offered **"Save this response shape as your contract?"** with a one-click **Save as Resource**, plus separate **Extract as Resource** and **Save as Example** actions, directly on the response itself (see `response-200-contract-nudge.png`). That is a feature no generic HTTP client has, and it is exactly the kind of thing the brief asks Postboy to do *better* than Postman precisely because it already understands the contract.

**Does it feel too much like a Postman clone?** No — the visual language (dense monospace, method/status color semantics, tab-per-endpoint model) is a shared *category* convention, not a copy. What it borrows from Postman is interaction maturity (keyboard shortcuts, cURL import/export, history), not Postman's information architecture. There is no "Collections" tree pretending to be the whole product; contracts, examples, and history are legitimately separate first-class views per endpoint, which Postman does not have.

**Strongest UX differentiator:** the response-viewer contract nudges (Finding above) combined with the field-level required/nullable/type contract table (`contract-tab-field-table.png`). Nothing else in the product communicates "this is not a request tool, it's a contract tool" as directly, in as few pixels, with as little required reading.

---

## 3. Primary Workflow Verdict

```
Project → Folder → Endpoint → Contract → Request → Send → Response → Contract Validation → Iterate
```

Walked twice: once against a pre-existing, fully-contracted endpoint (`GET /tasks/{id}` in the seeded TaskFlow project, which already has a linked `Task` resource with 8 fields), and once building a new endpoint from scratch against the real local backend.

**Existing endpoint (the "reuse" path, which the brief calls the workflow that matters most):** opening `GET /tasks/{id}` and clicking Send — the single most basic action possible on a fully-defined endpoint — fails immediately with a generic `Network Error: The url field must be a valid URL.` (`unresolved-path-network-error.png`). The endpoint's own stored path, `/tasks/{id}`, uses a placeholder syntax the app's variable system does not recognize (see Finding P0-3). There is no in-context hint that `{id}` needs a value, and the Params tab — the obvious place to look — only manages query-string parameters (`params-tab-no-path-vars.png`), not path segments. A brand-new user's very first "run something that's already built" experience is an unexplained failure.

**New endpoint (the "build" path):** materially better. Creating a `POST /auth/login` endpoint against the real backend, filling the Form-mode body editor, and sending produced a clean, fast, well-labeled cycle: 422 with a readable validation-error tree → fix → 200 with the actual response, contract-save nudges, a green tab-status dot with an accessible label, and a correctly populated History tab two requests later (`response-422-validation.png`, `response-200-contract-nudge.png`, `history-tab.png`). This half of the workflow is genuinely good.

**Biggest friction point:** the gap between these two experiences. The product's own value proposition is "define once, reuse everywhere" — but the reuse path is the one that's currently broken by a placeholder-syntax mismatch, and the seeded demo data (which is what any evaluator, teammate, or new hire will click first) demonstrates the broken path, not the working one.

---

## 4. "Why It Feels Like a Prototype" — Ranked Signals

1. **The first endpoint a new user is likely to click (any endpoint with a path parameter, which is most non-list endpoints in the seed data) fails immediately with a generic, unexplained error.** This is the single strongest "not ready" signal — it's not an edge case, it's the median endpoint.
2. **Duplicate default headers rendered with a straight face.** Opening the Headers tab of practically any endpoint in the TaskFlow project shows `Content-Type` and `Accept` each listed twice, both checked, both about to be sent (`run-view-duplicate-headers.png`). Nothing in the UI questions this. A product that trusts its own data this uncritically reads as unfinished, regardless of how the duplicate got there.
3. **A completely ordinary window size (900px, e.g. a MacBook Air in a tiled/split view with the Variables panel open) breaks the primary action.** Not "cramped" — genuinely broken: the Send button is rendered underneath the Variables panel and is not clickable (Finding P0-1). This is the kind of bug that erodes trust in daily use, not just first impressions.
4. **The product's own stated "strongest differentiator" (Contract Health) is invisible by default.** A brand-new tab on a fully-contracted endpoint shows nothing where the design spec calls for a muted "not yet validated" state — the concept doesn't even announce itself until after the user has already sent a request.

None of these require rethinking the architecture. All four are scoped, well-understood fixes — which is exactly why "prototype" undersells this product's actual state; it's a solid foundation with sharp, fixable edges.

---

## 5. P0 — Product-Quality Blockers

### P0-1 — Send button becomes physically unclickable at ~900px viewport width with the Variables panel open

- **Evidence:** At `900×800`, `getBoundingClientRect()` on the URL text input returns `{x: 515, width: 24}` — the path field is compressed to 24px, unreadable and unusable. The Send button's own rect is `{x: 559, width: 53}` (right edge 612px), but the Variables panel's left edge is at `x: 565` — **the Send button is rendered 6px underneath the Variables panel.** `document.elementFromPoint(580, 286)` (a point inside the Send button's own bounding box) returns a `<div>` belonging to the Variables panel's environment-row list, not the button. Closing the Variables panel at the identical 900px width immediately restores a fully working layout (`responsive-900-panel-closed-fixed.png` vs. `responsive-900-send-button-broken.png`).
- **Screenshot:** `responsive-900-send-button-broken.png`, `responsive-900-panel-closed-fixed.png`
- **User impact:** Any user running with the Variables panel open (a normal, encouraged state — it's how you check what's about to be sent) on a non-ultrawide laptop, a tiled/split window, or a smaller external monitor cannot send a request at all. There is no error, no visual cue that a control is missing — the button visually appears to not exist because it's occluded, not because it collapsed.
- **Root cause:** `frontend/src/lib/store.ts`'s persisted `sidebarWidth`/`variablesPanelWidth` (default 256px / 340px per `docs/rules/frontend.md`) are both fixed-flex-basis panels with no responsive collapse/overlay behavior below a combined-width threshold. The center content's request-bar row (`RequestPanel.tsx`) has no min-width enforcement, wrap fallback, or overflow handling — it silently loses space to the two side panels until a child control's rendered width goes negative-effective (occluded) rather than the layout reflowing.
- **Recommended fix:** Give the workspace shell a real minimum center-content width. Below it, either auto-collapse the Variables panel to an icon rail (matching the existing sidebar-collapse pattern already used for endpoint folders) or make the panel an overlay/drawer instead of a flex sibling, so it can never shrink the center column below a usable minimum. This is a shell-level fix, not a per-component one — it protects every workspace surface, not just the request bar.
- **Implementation leverage:** High — one layout-container fix, benefits every panel (Contract, Examples, History, Scenario Suite) that shares the same shell.

### P0-2 — Duplicate project default headers rendered and sent without deduplication

- **Evidence:** `docker compose exec app php artisan tinker` against the dev DB shows the TaskFlow project's `project_default_headers` table literally contains two `Content-Type` rows and two `Accept` rows (`01kz6dgrnqxckeczfzh10kvqbm`/`01kz6dgtvwyyn19sfef7xjgmzs` etc., inserted 3 seconds apart). `HeadersEditor.tsx`'s `visibleProjectDefaults` filter only de-duplicates against the endpoint's *own* draft headers (`draftHeaderKeys`), never against itself — so both duplicate rows render as two separate, independently-checked rows. This reproduces identically in two independent surfaces: the single-request Headers tab (`run-view-duplicate-headers.png`) and the Scenario Suite step editor's Headers section (`scenario-suite-edit-form-duplicate-headers.png`) — proof it's a shared render path, not a one-off.
- **Screenshot:** `run-view-duplicate-headers.png`, `scenario-suite-edit-form-duplicate-headers.png`
- **User impact:** Both duplicate rows are checked/enabled by default, so a real request from this project sends the same header key twice — most HTTP servers accept this silently and pick one value, but it's dead weight in every request payload, visibly confusing in the UI, and would actively break a server that rejects duplicate headers. More importantly: it signals that the product doesn't sanity-check its own persisted configuration before showing it to the user or putting it on the wire.
- **Root cause:** Investigated but not fully pinned down — current create-project code paths (`ProjectCreateModal.tsx`, `ProjectCreateInline.tsx`) both correctly disable their submit control while the creation mutation is pending, and `ProjectDefaultHeaderService::seedDefaults` is only called once, server-side, from `ProjectService::create`. The duplicate rows most likely predate a fix already made to one of these paths, or originated from a manual/test double-seed — but regardless of *how* the bad data was created, the product has **no defensive de-duplication when rendering or sending it**, which is the actual, fixable UX/robustness gap.
- **Recommended fix:** Two independent, cheap fixes: (1) de-duplicate `visibleProjectDefaults` by normalized key before render in `HeadersEditor.tsx`, so this class of bad data can never reach the screen or the wire again regardless of source; (2) add a unique constraint on `(project_id, lower(key))` in `project_default_headers` (or an application-level guard in `ProjectDefaultHeaderService`) so it can't recur.
- **Implementation leverage:** High — one small render-layer fix (de-dup) protects every current and future consumer of `useProjectDefaultHeaders`, and the DB constraint prevents recurrence at the source.

### P0-3 — No path-parameter UX; endpoints with `{param}`-style paths fail silently with a generic error

- **Evidence:** The seeded TaskFlow project's own endpoints (`GET /tasks/{id}`, `PATCH /tasks/{id}`, `DELETE /tasks/{id}`, `GET /projects/{projectId}/tasks`) — the majority of its non-list endpoints — use single-brace `{param}` path placeholders. `grep -rn "pathParam\|path_param" frontend/src/` returns nothing: path parameters are not a modeled concept anywhere in the frontend. The Run view's Params tab (`ParamsEditor.tsx`) parses only the query string (`parseQueryString`, splits on `url.indexOf('?')`) — it never inspects the path itself. Clicking Send on any such endpoint produces `Network Error: The url field must be a valid URL.` (`unresolved-path-network-error.png`), with no indication of which token is the problem or that `{id}` needed to be filled in at all.
- **Screenshot:** `unresolved-path-network-error.png`, `params-tab-no-path-vars.png`
- **User impact:** This is the primary "reuse an existing endpoint" workflow the brief specifically calls out as the thing that matters most — and it fails on first contact for any endpoint whose path isn't a flat literal. Critically, the app's *own* "New Endpoint" modal placeholder text models the correct, working convention (`/users/{{userId}}`, i.e. the app's real `{{var}}` variable syntax) — so the product already has a coherent, unified answer to path parameters (route them through the existing variable-resolution system, which already has autocomplete, chips, and resolved/unresolved visual states). The seed data simply doesn't use it, and more importantly, **nothing in the UI would catch or explain this mismatch** even for a real user who typed `{id}` out of Postman/Swagger muscle memory — an extremely likely mistake for exactly the audience this product targets.
- **Root cause:** No path-parameter detection/highlighting exists in `URLBar`/`VariableInput`. A single-brace token is just inert text to the interpolation engine (which only triggers on `{{`), so it's neither resolved nor flagged as unresolved — it fails only at network-call time, as a generic URL-construction error.
- **Recommended fix:** Do not build a second, Postman-style "Path Variables" subsystem — the product already has a better answer (`{{var}}` unified with the rest of variable resolution). Instead: (1) detect single-brace `{token}` segments in the URL bar and visually flag them (e.g., the same red/unresolved treatment already used for unset `{{var}}` tokens) so the mismatch is caught before Send, not after; (2) make the generic Network Error message path-aware — when the URL contains an unresolved `{{token}}` or a bare `{token}}`, name the specific token instead of the generic "must be a valid URL" string.
- **Implementation leverage:** Medium-high — touches the shared `VariableInput`/URL-bar interpolation path, so it fixes this for every endpoint in every project, not just this one demo.

---

## 6. P1 — Major UX / Polish Problems

### P1-1 — Contract Health is invisible until a response exists in the current tab session

- **Evidence:** `EndpointSummaryCard.tsx`'s `ContractHealthBadge` returns `null` (renders nothing) whenever `!resourceId || !response` — i.e., before the user has sent at least one request in that specific tab instance. `docs/rules/postman-ui.md` explicitly documents a third state for this: *"No resource linked / not yet run → muted (`text-muted-foreground/60`)"* with a dedicated `Shield` icon — this state exists in the design system's own spec but is not implemented; the component just omits the row entirely.
- **User impact:** The product's own stated differentiator ("Contract Health... one of Postboy's strongest differentiators," `docs/phase-6.md`) is completely absent from the first look at any endpoint, healthy or not. A user opening `GET /tasks/{id}` — which has a fully-defined 8-field `Task` resource linked — sees no signal at all that contract validation is even a feature until after they've successfully sent a request.
- **Recommended fix:** Implement the documented third state: render a low-emphasis `Shield`-icon row reading "Not yet validated" (or similar) whenever a resource is linked but no response exists yet in-session, matching the spec already written in `docs/rules/postman-ui.md`. This makes Contract Health a persistent, low-noise signal (exactly what the brief's Section 9 asks for) instead of a hidden report.
- **Implementation leverage:** Low effort, high visibility — a few lines in one component, but it's the single highest-leverage change for making the product's core differentiator legible on first contact.

### P1-2 — Base UI's hidden native `<select>` leaks into the accessibility tree app-wide

- **Evidence:** Every `Select` instance observed (environment picker in the top bar, Response Resource/Request Schema/Authentication pickers in the New Endpoint modal, others) exposes a second accessibility-tree node alongside the visible combobox button — a `textbox` whose accessible value is a raw internal sentinel (`__none__`, `inherit`) rather than a human label. Confirmed across at least 4 independent `Select` instances in a single session; this is the shared `components/ui/select.tsx` primitive (Base UI / `@base-ui-components`), so it is present on every Select in the app, not a local bug.
- **User impact:** A screen-reader or keyboard user browsing by form control lands on a confusing, duplicate, meaningless control (`"__none__"`, `"inherit"`) directly adjacent to the real, correctly-labelled combobox. This is the same underlying primitives library already flagged once in `CLAUDE.md` §9 for a related issue (`Checkbox`'s hidden input capturing `id`/`htmlFor`) — a second instance of the same class of problem from the same dependency.
- **Recommended fix:** Apply `aria-hidden="true"` (or the Base UI-recommended pattern for suppressing the fallback native `<select>` from the accessibility tree) to the hidden native select in the shared `Select` primitive. One shared-component fix.
- **Implementation leverage:** High — a single fix in `components/ui/select.tsx` clears this everywhere Select is used, which per this session's observation is most forms in the product.

### P1-3 — Scenario Suite step authoring remains a materially separate surface from the main request builder

- **Evidence:** Confirmed still true as of this pass (the team's own `docs/phase-6.md` documents this gap extensively and has already closed several of its sub-findings — endpoint picker, row editors, live validation, drag-reorder, resizable dialogs, dry run, extract-variable autocomplete are all shipped). What remains, confirmed live this session: the Scenario Suite step editor (`scenario-suite-edit-form-duplicate-headers.png`) is a good, well-built authoring surface in its own right — but it inherited the exact same duplicate-header bug as the main Headers tab (P0-2), which is the clearest possible proof the two surfaces still don't share one implementation for a concept as basic as "list this project's default headers."
- **User impact:** Bugs and future feature work have to be applied twice. This is a design-system leverage problem more than a user-facing one at this point (the team has clearly been closing this gap steadily), but it's worth tracking as the remaining highest-leverage consolidation opportunity in the Scenario Suite feature.
- **Recommended fix:** No new work implied beyond what's already tracked in `docs/phase-6.md` — this finding is here mainly to flag that P0-2's fix should be applied to the *shared* header-list rendering logic, not patched separately in both `HeadersEditor.tsx` and the Scenario Suite step editor, or the same bug-class will recur.
- **Implementation leverage:** Medium — mostly a "when fixing P0-2, fix it once" note.

---

## 7. P2 — Micro-UX Problems

- **Generic, unexplained network error copy.** `Network Error: The url field must be a valid URL.` (seen for both the unresolved-path case and any malformed URL) reads like a raw validation message rather than a client-authored one — it never names the actual field, token, or URL that failed. Low effort to make this specific (see P0-3's recommended fix, which subsumes this).
- **cURL-actions and base-URL affordances are icon-only with truncated labels at default widths.** The Base URL button (`Base URL: https://api.taskflow.dev/v1`) truncates to `api.taskflow.dev…` even at full 1440px width in a three-column EndpointSummaryCard layout — acceptable given the `title` tooltip is present, but worth a wider default clickable target given how central this control is to trusting "what will actually be sent."
- **The Examples and History empty states are well-written and encouraging** (`examples-empty-state.png` — clear CTA, one-sentence explanation of value) but are inconsistent in emphasis: Examples gets a full icon + heading + subtext + button treatment, History (checked live) is simply an empty list with a header row and no equivalent framing. Minor, but the asymmetry is noticeable once you've seen both.
- **Light theme was not visibly broken anywhere touched this session** (`light-theme.png`) — contrast, borders, and status colors all read cleanly. Noted here only because Section 18 of the brief asks explicitly; no action needed.

---

## 8. Contract-First UX Audit

- **Can I understand the contract at a glance?** Yes — the Contract tab's field table (`contract-tab-field-table.png`) shows name, type (color-coded per `docs/rules/postman-ui.md`'s semantics: string=blue, enum=green), and a required (●) / nullable (○) dot per field, all in a dense, scannable list. Field-level dots carry proper `aria-label`s ("Required field"/"Nullable field") — genuinely above-average attention to detail here.
- **Can I edit the contract without fighting the UI?** For simple flat resources, yes. Editing `WorkspaceProject` opened a clean modal with Name/Type/Null/Default columns and an "Add field" affordance (`resource-field-manager-modal.png`). Inheritance (`Parent resource` dropdown, currently `None` in every resource inspected this session) was not exercised against a real multi-level chain in this pass — no resource in the seed data actually extends another, so the `ResourceContractTree` ancestor-chain rendering described in `docs/rules/frontend.md` could not be evidence-verified live this session.
- **Does the UI expose the relationship between an endpoint and its contract?** Yes, directly and persistently — the EndpointSummaryCard's three-pillar strip is the clearest single piece of contract-first UX in the product.
- **Does the product prevent unnecessary manual JSON authoring?** Yes, consistently — the Form-First principle (`docs/rules/postman-ui.md`) is genuinely implemented, not just documented: the request Body editor defaults to Form-mode key/value rows (`body-form-mode.png`), and the Scenario Suite's Assertions section defaults to type/operator/value row pickers rather than raw JSON (`scenario-suite-edit-form-duplicate-headers.png` shows this live — "Status code / is / 200" as a structured row, not text).
- **Does the contract actively improve the request-building experience?** Partially. The "Generate from body" / "Start blank" Request Schema affordance and "Save this response shape as your contract?" nudge both show the product actively offering to turn what you already did into a contract — a strong, differentiated pattern. What's missing is the inverse: an already-defined contract (a DTO with fields) does not appear to pre-populate the Body form's rows on first open of a fresh endpoint tab in the way `docs/rules/frontend.md` describes ("Form rows seeded from DTO fields when a DTO exists and no rows are present") — this specific path was not verified live this session because no seeded endpoint had both a DTO and an empty draft simultaneously; flagged as unverified rather than broken.

**The "delete all branding" test:** if you stripped colors and the Postboy wordmark, would the contract-first value still be obvious from interaction alone? Largely yes — the three-pillar strip, the field-table required/nullable/type semantics, and the response-viewer's "save as contract" nudges are all structural, not decorative. The one place this test fails is Contract Health (P1-1): with no visual health signal at all until after a send, there's nothing to strip in the first place.

---

## 9. Request Runner Audit

- **Params:** Query-string only, correctly round-trips `?key=value` pairs including `{{var}}` tokens without over-encoding. Does **not** cover path parameters (P0-3).
- **Headers:** Clean row editor with inherited-project-default rows visually distinguished (dashed border, "project" right-aligned label) from endpoint-specific rows, auth-derived rows shown read-only/masked with a reveal toggle. Undermined by the duplicate-row bug (P0-2).
- **Body:** Form/Raw toggle works exactly as documented — Form is default, Raw is opt-in, a line-numbered code-editor-style textarea for Raw mode. Confirmed live through a full 422→200 request cycle.
- **Auth:** Not deeply exercised this session (endpoint created with "No Auth" for the live test); the seeded `Bearer Token` endpoints show the derived `Authorization` header correctly masked/maskable in the Headers tab.
- **cURL:** "Edit as cURL" / copy-as-cURL affordances present in the request-bar overflow menu; not exercised end-to-end this session.
- **Send / keyboard:** `Cmd/Ctrl+Enter` documented and present in the shortcuts reference; button-click path confirmed working (when not occluded — see P0-1).
- **Request state / dirty state:** Tab-level status indicators are excellent — the tab itself carries both a colored dot and a real accessible label (`"Last response status 200"`, `"Request failed"`) rather than relying on color alone, which is a genuinely strong accessibility choice most competitors skip.
- **Existing-endpoint reuse:** This is where the runner most needs investment — see P0-3. A contract-first product's request runner should make "this endpoint already has everything it needs" obvious; right now a path-parameterized endpoint makes the opposite impression.

---

## 10. Response / Drift Audit

- **HTTP result:** Status, timing (ms), and size (bytes) are all shown inline, color-coded to the documented status-family semantics (`response-200-contract-nudge.png`, `response-422-validation.png`).
- **Structured vs. raw:** Pretty/Raw toggle present; Pretty mode renders a collapsible, syntax-colored tree with per-node expand/collapse and a global Expand All/Collapse All, plus a one-click Copy.
- **Contract nudges:** The standout feature of this whole audit — a live response with no linked resource offers **"Save this response shape as your contract?"** with an inline **Save as Resource** action, plus **Extract as Resource** and **Save as Example** buttons directly in the response header row. This is exactly the kind of contract-first behavior the brief asks Postboy to have that Postman structurally cannot.
- **Drift validation:** Not exercised against a real drift case this session (would require a linked resource whose shape has since diverged from a live response) — the `ContractHealthBadge` code path (§ P1-1) confirms the mechanism exists and is wired to `useDriftValidation`, but a live drift-violation render was not captured. Flagged as unverified, not broken.
- **Error responses:** The 422 case rendered a clean, readable `message` + expandable `errors` tree (`response-422-validation.png`) — good, information-dense, no raw JSON dump.

---

## 11. Request Chaining Audit

Request chaining exists and is materially more capable than a first skim suggests — it is not a gap, contrary to what the brief's framing anticipates might be found. The Scenario Suite step editor (`scenario-suite-edit-form-duplicate-headers.png`) has a live, working **Extract Variables** section (`jsonPath` → `variableKey` → scope [`env`/`project`/`global`]) and a working endpoint-picker authoring path, both already shipped per `docs/phase-6.md`'s own record (Findings 1, 6, 8/9 all closed). This session's live inspection of the "Task Lifecycle" scenario suite confirmed a real 4-step, 3-thread, 150ms-delay suite with a Login step's extracted `$.token → auth_token (env)` rule visibly configured.

What the chaining UX still doesn't have, confirmed by inspection this session: a **single-request-builder-native** chaining affordance — i.e., "use this response field as a variable" directly from the single-request Response viewer, outside the Scenario Suite modal entirely. Today, chaining is a Scenario-Suite-only concept; a user debugging a two-step flow interactively (not as a saved suite) has no lightweight way to say "take `token` from this response and use it in the next request" without formally building a suite. This is a real product gap, not a UI polish issue — flagged here as a gap rather than pretended-existing, per the brief's explicit instruction.

---

## 12. Workspace / Information Architecture Audit

The Projects → Endpoints (folders) → Resources → Scenario Suites sidebar hierarchy (`sidebar-project-expanded.png`) is legible and consistently structured project-to-project. Endpoint tabs, view-mode tabs (Run/Contract/Examples/History), and the tab-close/tab-status-dot pattern all worked exactly as documented in `docs/product-vision.md`'s established Phase 4 patterns — multiple endpoint tabs stayed open and independently tracked their own status (one red "Request failed," one green "Last response status 200") simultaneously without cross-contamination, confirmed live. Search (`Cmd/Ctrl+K`), new-folder, and new-endpoint affordances are all present and appropriately scoped per project. Empty states at every level (no project selected, no endpoints, no resources, no scenario suites) consistently communicate "Contract-First API Workspace" rather than a bare CRUD-table emptiness (`workspace-project-selected-empty.png`).

---

## 13. Responsive Design Audit

| Area | Current Behavior | Failure | Ideal Behavior | Priority |
|---|---|---|---|---|
| Request bar (URL input + Send) | Fixed-flex-basis side panels shrink the center column with no floor | At 900px with Variables panel open, URL input collapses to 24px and Send is rendered *underneath* the Variables panel — physically unclickable, confirmed via `elementFromPoint` | Enforce a minimum center-content width; collapse/overlay the Variables panel below it | P0 |
| EndpointSummaryCard 3-pillar strip | Fixed `flex gap-6` row, no wrap strategy | At 900px, "Response Resource" and "Authentication" labels wrap awkwardly and the Authentication value truncates mid-word with no ellipsis | Stack pillars vertically or truncate with visible `…` below a width threshold | P1 |
| Sidebar (256px) | Fixed width, user-resizable via drag handle, no responsive collapse | Contributes to the 900px squeeze alongside the Variables panel | Auto-collapse to icon rail below a combined-width threshold (same fix as P0-1) | P0 (shared) |
| 1024px, Variables panel open | Center content already visibly tight (~430px) but not yet broken | None observed at this exact width | — | — |
| 1440px (default) | No issues found in this session | — | — | — |

Viewports below 900px (768px, 600px, mobile-scale) were not tested this pass — the 900px failure was severe and evidence-worthy enough on its own that further narrowing would only restate the same root cause at greater severity, and the fix (shell-level minimum-width + panel collapse) is identical regardless of how much narrower it's tested. This is flagged honestly as a scoping choice, not a gap papered over.

---

## 14. Resizable Workspace Audit

- **Confirmed working:** left sidebar and Variables panel both have visible drag handles (`separator "Resize sidebar"`, `separator "Resize variables panel"`) and are independently resizable, per `docs/rules/frontend.md`'s documented min/max constraints. The Scenario Suite run dialog has a maximize/expand toggle (top-right icon, `scenario-suite-run-dialog.png`), consistent with `docs/phase-6.md`'s Finding 5 remediation (resizable dialog primitive).
- **Missing:** neither the sidebar nor the Variables panel collapses or converts to an overlay at narrow total-window widths — they only ever get *user-shrunk*, never *auto-adapt*. This is the direct cause of P0-1. A resizable panel that can be dragged to 200px min width is not the same as a panel that gets out of the way automatically when the window itself is small — the former is a power-user feature, the latter is a responsiveness requirement, and only the former exists today.
- **Not tested this session:** whether the Contract tree, response tree, or Scenario Suite dialog independently overflow/scroll correctly under extreme content (very deep resource inheritance, very large response bodies) — flagged as unverified.

---

## 15. Design-System Audit

- **Genuine, load-bearing shared primitives exist and are used consistently:** the Form/Raw toggle pattern (`role="tablist"`, labelled per-instance per `docs/rules/postman-ui.md`'s own documented convention for disambiguating multiple toggles in one view) appears identically in the Body editor and the Scenario Suite Assertions editor — confirmed both instances render correctly labelled tablists.
- **One systemic primitive bug found:** `components/ui/select.tsx`'s Base UI-backed native `<select>` fallback leaks into the accessibility tree app-wide (P1-2) — a single fix, high leverage, because it's the shared primitive behind every dropdown observed this session (environment picker, method picker, auth-type picker, resource pickers).
- **One systemic data-rendering bug found:** the project-default-headers list-rendering logic is either literally duplicated between `HeadersEditor.tsx` and the Scenario Suite step editor, or shares a code path that doesn't defensively de-duplicate (P0-2/P1-3) — worth consolidating into one shared component regardless of which is true, since the bug manifesting identically in both places either way indicates they're not currently unified.
- **No evidence of "almost the same component built three different ways"** was found for buttons, inputs, dialogs, or tabs in the surfaces actually visited this session — the shadcn/ui primitive usage looked disciplined and consistent throughout.

---

## 16. Accessibility Audit

Real findings from live interaction, not a checklist pass:

- **Positive:** dot-based status indicators (tab execution dots, contract-health dots) are never color-only — every one observed carries a matching `aria-label` or adjacent text (`"Request failed"`, `"Last response status 200"`, `"Required field"`, `"Nullable field"`). This is above the bar most developer tools clear.
- **Positive:** the multi-toggle disambiguation convention documented in `docs/rules/postman-ui.md` (`aria-label="Body input mode"` etc. on each `tablist`) is real and correctly implemented, confirmed on the Body editor's Form/Raw toggle.
- **Negative (P1-2):** Base UI Select's hidden native `<select>` is not properly suppressed from the accessibility tree, exposing meaningless sentinel-value controls (`"__none__"`, `"inherit"`) to screen-reader/keyboard users on every Select instance in the app.
- **Not deeply tested this session:** focus-trap behavior in dialogs, Escape-to-close on every surface, and full keyboard-only completion of the primary workflow end-to-end (Send was reached via mouse click in all live tests this session). Flagged as unverified rather than assumed-fine, given the P0-1 finding demonstrates that mouse-reachability itself can't be taken for granted at all viewport sizes.

---

## 17. Benchmark Against Postman

| Area | Postboy | Postman / Mature Pattern | Verdict |
|---|---|---|---|
| Contract-derived response actions ("Save as Resource" nudge on a live response) | Present, one-click | Not a Postman concept at all | **Better** — this is Postboy's real differentiator |
| Path parameters | Not modeled; single-brace paths fail silently | Auto-detected `:param`/`{{param}}` segments get a dedicated, always-visible "Path Variables" table | **Worse** (P0-3) |
| Header/variable resolution transparency | Chips, hover-preview, session override — genuinely good, confirmed working | Environment/variable resolution is similarly transparent | **Comparable** |
| Keyboard shortcut reference | Full, well-organized, Mac/Win split, `?` to open | Postman has an equivalent | **Comparable** |
| Panel resizability at narrow windows | Breaks at 900px (P0-1) | Postman's three-pane layout degrades more gracefully at comparable widths | **Worse** |
| Request/response history | Clean, correctly scoped per-endpoint, replay-ready | Comparable | **Comparable** |
| Assertion/validation authoring | Structured type/operator/value rows, no free-text expressions by design (Guardrail 3) | Postman uses a JS test-script sandbox | **Different by design** — Postboy's constraint is deliberate and arguably safer/more scannable for the stated audience, at the cost of raw flexibility |

---

## 18. Top 20 Highest-ROI Improvements

Ranked by (impact × frequency × leverage), not raw severity alone.

1. **[P0]** Fix Send-button occlusion at narrow widths with Variables panel open — shell-level min-width + panel collapse (P0-1).
2. **[P0]** De-duplicate project default headers in `HeadersEditor.tsx`'s render path + add a DB uniqueness guard (P0-2).
3. **[P0]** Add path-parameter (`{token}`) detection/highlighting to the URL bar, reusing the existing unresolved-variable visual language (P0-3).
4. **[P1]** Implement the documented "not yet validated" muted Contract Health state instead of rendering nothing (P1-1).
5. **[P1]** Suppress Base UI's hidden native `<select>` from the accessibility tree in the shared `Select` primitive (P1-2).
6. Make the generic "Network Error: The url field must be a valid URL" message name the actual offending token/field.
7. Consolidate the Scenario Suite step editor's header-list rendering onto the same component/data path as the main Headers tab, so P0-2's fix can't drift out of sync again (P1-3).
8. Add a lightweight "use this field as a variable" affordance directly on the single-request Response viewer, for interactive chaining outside the Scenario Suite modal (§11 gap).
9. Verify and, if needed, fix DTO-field-seeded Body form rows on first open of a fresh tab (flagged unverified in §8).
10. Give the EndpointSummaryCard's 3-pillar strip a defined stacking/truncation strategy below ~1050px instead of raw wrap.
11. Widen the clickable Base URL affordance (currently a small truncated button) given how load-bearing it is for trust in "what will actually be sent."
12. Bring the History tab's empty state up to the same icon+heading+CTA treatment already used for Examples, for visual-language consistency.
13. Verify drift-violation rendering live against a real linked-resource mismatch (currently code-verified only, not visually confirmed).
14. Audit remaining `Select`/combobox-adjacent primitives for the same hidden-input a11y-tree pattern already found twice in this codebase (Checkbox per `CLAUDE.md` §9, Select per P1-2) — likely a systemic Base UI integration issue worth a one-time full sweep.
15. Confirm keyboard-only completion of the full primary workflow (currently unverified — mouse was used throughout this session's live tests).
16. Test and, if needed, fix Contract tree rendering for a real multi-level resource inheritance chain (no such chain existed in the seed data to verify against).
17. Consider a lighter-weight visual distinction between "endpoint has 0 examples" and "endpoint has 0 history" empty states vs. their current near-identical structure, so users don't have to read the body copy to tell which tab they're on.
18. Confirm cURL import/export round-trips correctly for endpoints using the app's `{{var}}` path-parameter convention once P0-3 ships (regression risk to watch).
19. Sweep the codebase for other server-response-shaped error strings leaking into the client UI verbatim (the "url field must be a valid URL" wording strongly suggests a Laravel-style validation message being surfaced client-side without a client-authored rewrite).
20. Once P0-1's shell fix lands, re-test the Scenario Suite's resizable/maximizable run dialog at the same narrow widths — it shares the same shell and was not independently verified at 900px this session.

---

## 19. Product-Wide Design Principles

Derived from this audit's actual findings, not generic advice:

- **Every workspace panel that competes for horizontal space with the center content must have a defined floor and a collapse/overlay behavior below it.** A drag-resizable panel is not a responsive panel — P0-1 proves the difference is not academic.
- **Data rendered from the backend must be defensively de-duplicated at the render layer, not merely trusted.** P0-2 shows that trusting persisted state uncritically produces a UI that looks broken even when the underlying feature logic is otherwise correct.
- **Every placeholder/template syntax the product recognizes must be visually distinguishable from syntax it doesn't.** P0-3 is fundamentally a case of the UI going silent exactly when it should have spoken up — an unrecognized `{token}` should look different from a resolved one, not identical until Send fails.
- **A signal the product vision calls a "strongest differentiator" must be visible before the user does anything, not only after.** Contract Health should announce its own existence in its idle state, per P1-1 — a differentiator that's invisible until earned isn't functioning as a differentiator.
- **Shared primitives (Select, Checkbox) must be audited as a class once a pattern of hidden-input accessibility leakage is found once**, per P1-2 and the pre-existing `CLAUDE.md` §9 Checkbox note — the same underlying library produced both.

---

## 20. Implementation Roadmap

### Quick wins (high impact / low effort)
- P0-2 header de-duplication (render-layer fix)
- P1-1 Contract Health muted/idle state
- P1-2 Select accessibility-tree suppression
- P2 network-error message specificity

### Shared component improvements
- P0-1 shell-level minimum-width + panel collapse/overlay (protects every workspace surface)
- Consolidate header-list rendering between the main Headers tab and Scenario Suite step editor (P1-3)
- One-time sweep of Base UI-backed primitives for the hidden-input a11y pattern (Top-20 #14)

### Major UX refactors
- P0-3 path-parameter detection/highlighting, unified with the existing `{{var}}` interpolation and unresolved-variable visual language
- Interactive (non-Scenario-Suite) response-field-to-variable chaining affordance (§11 gap)

### Long-term product polish
- DTO-seeded Body-form-row verification/fix
- Drift-violation live visual verification
- Multi-level resource inheritance tree verification against a real chain
- Empty-state visual-language consistency pass (Examples vs. History)

This roadmap deliberately does not introduce any new feature area outside what `docs/phase-6.md`/`docs/product-vision.md` already scope for the current phase — every item above is a fix or a consolidation of something that already exists, per the brief's Section 30/31 discipline.
