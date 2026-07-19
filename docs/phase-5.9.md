# Phase 5.9 — Postman-Parity UX & First-Run Clarity

## Milestone Goal

Postboy gets **one shot** with each Postman user. The moment someone imports a collection and the workspace feels foreign — jargon they don't recognize, a URL bar they have to scroll sideways to read, a modal that spills off its own edges — they close the tab and go back to Postman. Postboy's *additional* value (contract-first schemas, drift detection, examples) only lands if the **base experience is at least as frictionless as Postman's**. Today it isn't, in four specific, reproducible ways.

This phase is not new features. It is **removing the friction that makes a Postman user feel lost** in the first five minutes, so the contract-first features actually get a chance to be discovered. Everything here was found by driving the live app (Playwright) against a real, multi-layered API (`rx-dev.isupply.tech/isupply-development/api/v1/...`), not from theory.

**When Phase 5.9 closes:** a Postman user imports a real multi-layered collection, and every screen they touch in the first session — the URL bar, the cURL import, the request/response panels, the contract surface — reads clearly, stays inside its bounds, and explains itself in language they already know.

---

## 🛑 Critical Phase Gate Rule

Phase 5.8 (Cross-Origin Request Execution) owns *how a request leaves the process*. Phase 5.9 owns *how the request is read and built on screen*. They do not overlap. 5.8's two pending items are both manual Electron-runtime verifications (`docs/phase-5.8.md` DOD, Track B) that require a GUI rebuild — they do not block any 5.9 frontend work and can be closed independently.

**Do not** flip `CLAUDE.md` Section 1 to "Phase 5.9" until 5.8's proxy + Electron verification items are signed off. This document is the *plan* for 5.9; the active-phase pointer stays on 5.8 until 5.8's DOD is fully checked.

---

## 🔬 Audit Evidence (how these findings were produced)

Live walkthrough of the running app (`localhost:5174`), logged in as the seeded user, against the existing **RX** project — a genuine multi-layered API import (`perms / Api / GET dashboard`, base `https://rx-dev.isupply.tech/isupply-development/api/`). Screenshots captured per finding. Each deliverable below cites the exact component and, where known, the line anchor.

**Second audit pass** (Playwright, `localhost:5175`, same RX project, 1440×900 + 1280×800, dark + light): re-confirmed Tracks A/B with additional DOM measurements (below), and surfaced the new items folded into Tracks A, C, and E. 21 screenshots captured; findings verified via `getBoundingClientRect()`/`getComputedStyle()`, not visual impression alone — one suspected bug (a theme flip on modal open) was checked and disproved before being written up.

---

## 🎯 Phase 5.9 Deliverables

---

### Track A — URL Bar & Base-URL Legibility

**Current state:** `URLBar.tsx` (lines 185–193) renders the resolved base URL as a full, fixed-width monospace pill to the left of the path input:

```
[ https://rx-dev.isupply.tech/isupply-development/api/ ] [ /isupply-development/api/v1/dashboard/?start_date=2025-05-01&end_… ] [Send]
```

Two problems, both confirmed on screen:

1. **The base URL eats ~35–40% of the bar.** The actual path — the part the user is editing — is crammed into the remainder and its query string scrolls off the right edge. On the audited endpoint you cannot see `end_date` without horizontally scrolling the input. **Confirmed on the second pass:** `scrollWidth: 600` vs `clientWidth: 540` at 1440px, with zero ellipsis/fade/icon signaling truncation — the query string just silently ends mid-string. At 1280px with the Variables panel open it degrades further, showing only ~14 characters of path (`/isupply-devel`) — the entire query string is hidden with no cue more exists.
2. **The base and the path visibly overlap.** The pill ends in `…/isupply-development/api/` and the path *starts* with `/isupply-development/api/v1/dashboard/`. The shared segment is printed twice, which reads as a bug even when the send URL is correct. (Root cause of the overlap is the importer — see **Track D**.)

**Target state:** the base URL becomes a **compact, glanceable chip** — present but not dominant — and the path input reclaims the freed space.

- `[x]` **Collapse the base-URL pill into a chip.** Replace the full-width prefix span with a compact chip: a small `Globe`/`Link` (lucide) icon + a short label. Label rule:
  - If the resolved base URL came from a variable (`{{baseUrl}}`), show `{{baseUrl}}` — this matches how Postman users already read it.
  - Otherwise show the host only, elided: `rx-dev.isupply.tech…` (never the full path segment).
- `[x]` **Distinct, non-competing color.** The chip must be visually distinguishable from the existing emerald `{{var}}` chips (`URLBar.tsx` `ChipSpan`) so "base" ≠ "user variable". Use a neutral/slate treatment (e.g. `bg-muted/40 text-muted-foreground border-border`) with the icon carrying the semantic. Do **not** reuse the emerald resolved-variable style — that meaning is taken (`docs/rules/postman-ui.md` → "Do not invent new meanings for these colors").
- `[x]` **Full value on hover.** Hovering the chip shows a popover/tooltip with the complete resolved base URL (the existing `title=` is the floor, not the ceiling — use the same portal-tooltip pattern already built for `ChipSpan` so it's readable and copyable).
- `[x]` **Click-through to edit.** Clicking the chip jumps to the project's base-URL setting (Project settings / env), so a user who sees the wrong base can fix it without hunting.
- `[x]` **Resolved-URL preview affordance.** Because the base is now abbreviated, provide the *effective* full URL somewhere non-intrusive — reuse the existing cURL preview panel (`CurlPreviewPanel`) or add a one-line muted "→ full URL" under the bar on focus. The user must always be able to confirm exactly what will be sent.
- `[x]` **De-duplicate the displayed overlap.** When the path already begins with the base URL's path segment, the chip + path must not render the segment twice. Detect the shared prefix at display time and show the path relative to the base. (Correctness of the *sent* URL is Track D; this item is the *display* fix so it reads right even on already-imported endpoints.)
- `[x]` **Fold the orphaned "auth" pill into this same cluster.** A separate floating "Switch to Auth tab" pill sits top-right of the URL row, spatially disconnected from both the URL bar and the "Auth" tab below it, and duplicates the "AUTHENTICATION: Bearer Token" chip already shown in the metadata strip. Resolve as part of the base-URL-chip work: either fold it into the metadata strip or drop it in favor of the Auth tab itself — first impression today reads "orphaned control," not "quick action."

**Design note (my recommendation):** the ideal end-state, and the one most faithful to Postman, is to stop treating the base URL as a separate pill entirely and instead represent it *inline* as a `{{baseUrl}}` variable chip that is part of the editable URL string — identical mechanics to the variable chips already in `URLBar`. That unifies the mental model (everything in the bar is "the URL"; variables are chips) and is exactly what a Postman user expects. It's a larger refactor than the collapse-to-chip above, so the checkboxes ship the pragmatic win first; the inline-chip model is the follow-on if time allows.

---

### Track B — cURL Import Modal Containment

**Current state:** `CurlImportDialog.tsx` sets `DialogContent className="sm:max-w-lg"` (line 200), but the parsed-preview block (lines 216–262) grows **wider than the dialog** once a realistic cURL is pasted. Confirmed on screen: with a long bearer token, several headers, query params, and a JSON body, the preview panel and the entire footer (`Cancel / Run Only / Create Endpoint`) spill past the modal's rounded chrome on both sides.

**Re-confirmed on the second audit pass** with exact measurements: preview content measured 987px wide inside a 512px dialog. Because neither the dialog nor `<body>` scrolls horizontally (`overflow: hidden`), the overflow is simply clipped rather than made reachable — the auth-type badge loses its label ("Bear" instead of "Bearer") and the **Create Endpoint button's right edge sits at x:1467 against a 1440px viewport**, i.e. partially off-screen. This is the single highest-risk item in the whole audit: it's in the file most likely to be live-demoed tomorrow, and a primary CTA rendering off-screen is the one failure mode that visibly embarrasses a walkthrough.

**Root cause:** the dialog has a max width, but nothing inside is told it may not exceed it. Long unbroken tokens and the preview tables establish an intrinsic min-width that overrides `max-w-lg`, because the flex/table children lack `min-w-0` / fixed table layout. `break-all` is present on some cells but the table itself still expands.

**Target state:** the modal holds a firm width; all content wraps or scrolls *inside* it. Nothing crosses the border.

- `[x]` **Firm the container.** `DialogContent` gets an explicit, fixed max width and `overflow-hidden`; widens to `sm:max-w-2xl` once a cURL is parsed (`sm:max-w-lg` in the empty state). Width is content-independent (`w-full` + `max-w-*`, no intrinsic-content growth).
- `[x]` **`min-w-0` on every flex descendant** in the preview block so a long child can shrink instead of forcing the parent wide — applied to the top-level body wrapper, the preview card, the method/URL row, and the params column.
- `[x]` **`table-fixed w-full` on the params/headers tables** with an explicit `colgroup` (35%/65%) so the key/value columns have bounded widths and long values wrap via `break-all` instead of stretching the table.
- `[x]` **Body `<pre>` bounded** — the JSON body keeps `overflow-auto max-h-20` and now also has `max-w-full min-w-0` so a single long line scrolls internally rather than widening the dialog.
- `[x]` **Footer follows.** Once the body is constrained, `DialogFooter` no longer gets dragged wide — the footer takes its width from the now-fixed `DialogContent`.
- `[x]` **Regression check across widths.** `tsc --noEmit`, `eslint`, and the full `vitest run` (1103 tests) pass; existing `CurlImportDialog.test.tsx` coverage (6 tests) still green. Live Playwright re-verification at the audited payload size was blocked this session (browser instance locked by another concurrent MCP session) — recommend a manual pass before the demo.

---

### Track C — Contract / Resource / DTO Onboarding & Inference

**Current state (the biggest gap).** The Contract tab is where Postboy's *differentiator* lives, and it is exactly where a Postman user is most likely to bounce. Confirmed on screen:

- The empty Contract tab shows `No request schema defined for this endpoint` + a bare `Create Schema` button, and `RESPONSE RESOURCE → Select or create resource…` — **no explanation of what a Request Schema or Response Resource is, or why anyone would make one.** These are Postboy-native concepts ("DTO", "Resource", "drift") that do not exist in Postman's vocabulary.
- Creating a schema drops you into a **manual, field-by-field table** (`NAME / TYPE / REQ / NULL / DEFAULT`, "No fields defined yet", "Add field"). Nobody migrating from Postman will hand-type a schema. The payload data they need is *right there* in the request body and the last response — but the contract surface doesn't use it.
- The panel is **~75% dead space** — a single input and a dropdown floating in black. It reads as unfinished.
- The Run→Contract link exists one way (`define in Contract →` in the EndpointSummaryCard), and the response pane already has **`Extract as Resource`** (`RequestPanel.tsx:385`) — but the *request* side has no equivalent "infer from body," even though the inference logic already exists in the codebase (`importPostman.ts` → `extractDTOFields` / `inferFieldType`, lines 179–215).

**Target state:** a Postman user never has to hand-build a contract, always understands what it's for, and is offered it at the moment they have the data — not confronted with jargon on an empty screen.

- `[x]` **Infer request schema from a real payload.** Add "Generate from body" (and/or "Paste JSON to infer fields") to the schema editor, reusing the existing `inferFieldType` / `extractDTOFields` inference. One click turns the current request body into a typed DTO. This is low-lift — the inference already ships in `importPostman.ts`; this exposes it in the UI.
- `[x]` **Symmetry with the response side.** `Extract as Resource` already exists on a 2xx response (`RequestPanel.tsx:385`). Mirror it for the request: from the Body tab, "Save this shape as the request schema." The two directions (request→DTO, response→Resource) should feel like one gesture.
- `[x]` **Plain-language framing at the point of jargon.** Every Postboy-native term gets a one-line, Postman-speak subtitle the first time it appears:
  - *Request Schema* → "What your API expects in the body — used to catch bad requests before you send them."
  - *Response Resource* → "The shape your API returns — Postboy checks live responses against it automatically."
  - *Drift* → "When the live response stops matching the shape you documented."
  - Keep the technical term (it's the product identity per `docs/rules/postman-ui.md`), but never show it *alone* on first contact.
- `[x]` **Kill the dead space with a guided empty state.** The empty Contract tab should teach, not stare back. Show: a one-sentence value line, a small annotated example of a schema/resource, and the two primary actions ("Generate from body" / "Extract from last response") as real buttons — not a lone `Create Schema`. Confirmed on the second pass: roughly 550–700px of the 900px-tall viewport below "Add field" is unused canvas — same "unfinished screen" pattern as item below.
- `[x]` **Same pattern applies to first-load.** With exactly one project in the workspace, login still drops the user on a centered "Select a project to get started" empty state instead of auto-opening the only project (or the last-viewed one) — an extra dead click before any work is possible, every session. Where a project-selector screen is unavoidable (2+ projects), apply the same guided-empty-state treatment as the Contract tab rather than a bare centered prompt.
- `[x]` **Opportunistic offer, not a wall.** Run must stay 100% usable without ever opening Contract (progressive disclosure — `docs/rules/frontend.md` "Run = Discovery"). After a successful response with no linked resource, surface a *dismissible* inline nudge: "Save this response shape as your contract?" — so the feature is discovered by doing, not by reading an empty tab.
- `[x]` **No empty-DTO dead-ends.** Reproduced in audit: clicking `Create Schema` and leaving persists a `Request DTO · 0 fields` that then shows in the EndpointSummaryCard as if configured. An empty schema should either not persist, or render as "started, no fields yet" rather than a completed-looking `0 fields`.

**Design note (my recommendation):** the through-line for this whole track is *"the data already exists — stop asking the user to retype it."* The request body, the live response, and the imported examples are three payloads Postboy already holds. Every contract a user could want can be inferred from one of them. Position inference as the default path and hand-editing as the refinement, and the "not intuitive / not easy to use" problem largely dissolves.

---

### Track D — Postman Import Fidelity for Multi-Layered APIs

**Current state:** `importPostman.ts` → `extractPath()` (lines 173–177) stores Postman's raw URL verbatim as the endpoint path and **never reconciles it against a base URL**:

```ts
function extractPath(url) {
  if (typeof url === 'string') return url
  return url.raw ?? (url.path ? '/' + url.path.join('/') : '/')
}
```

The importer also dumps collection variables straight into project variables (`executeImport`, lines 440–446) without recognizing a `{{baseUrl}}`-style host prefix. Net effect on a multi-layered API: the project base URL and the stored path share a prefix (`/isupply-development/api/`), which is what produces the **duplicated segment** seen in Track A — and, depending on how the base is resolved at send time, risks a doubled path in the actual request. This is the "import isn't perfect for multi-layered APIs" problem stated directly.

**Target state:** import produces clean, non-overlapping `base URL + path` pairs for layered APIs.

- `[x]` **Detect and set a base URL on import.** When collection items share a common host/prefix (or a `{{baseUrl}}` variable is present), set it as the project's base URL and store endpoint paths *relative* to it. Layered prefixes (`/isupply-development/api`) belong to the base, not repeated on every path.
- `[x]` **Strip the base from stored paths.** `extractPath` (or a normalization pass over the built `ImportPlan`) removes the resolved base prefix so `path` starts at the endpoint's own segment (`/v1/dashboard/`), not the shared root.
- `[x]` **Idempotent re-import & overlap guard.** Never emit a path that begins with the base URL's path segment; if detected, collapse the overlap. Covers both fresh imports and "import into existing project."
- `[x]` **Test coverage** (`importPostman.test.ts`, already modified in the working tree): a layered collection with a shared prefix imports to non-overlapping base+path; a `{{baseUrl}}` variable is recognized as the base; re-import doesn't double the prefix.

**Scope guard:** this track is *path/base normalization only*. It does not touch folder-depth flattening (`MAX_FOLDER_DEPTH`, already handled) or DTO/example extraction beyond what Track C covers.

---

### Track E — Adjacent Overflow & Polish (small, high-visibility)

Found during the audit; cheap to fix, disproportionately visible in a demo. Items marked **[DEMO-CRITICAL]** were confirmed on the second audit pass to render as visibly broken, not just suboptimal — prioritize them alongside Track B.

- `[x]` **[DEMO-CRITICAL] "Save Auth" button clipped.** `AuthPanel.tsx:60` (`flex flex-col gap-4 p-3 flex-1 overflow-y-auto`) is technically scrollable, but the Run tab's resizable request/response split can give it less height than its own content (Token field + helper copy + Save button), and there's no visible scrollbar thumb at rest — the button sits at the panel edge and reads as broken, not scrollable. Fix: give the pane a sensible `min-height` before the drag-divider can shrink it further, auto-scroll the button into view on tab switch, or make the scrollbar persistently visible.
- `[x]` **[DEMO-CRITICAL] Folders have no affordance when collapsed.** `FolderRow.tsx:135` and `:310` hide the chevron entirely (`!expanded && 'invisible'`) when collapsed, and no folder icon renders anywhere in the row — collapsed, a folder is visually indistinguishable from static section text. This is the single biggest "web app, not desktop app" tell in the sidebar. Fix: always render the chevron, rotate it (`rotate-90` on expand) instead of toggling `invisible`; add a `Folder`/`FolderOpen` lucide icon before the name at both anchors.
- `[x]` **Header value overflow + no copy/reveal.** In the Headers editor, a long `Authorization: Bearer …` value overflows its cell with a warning glyph pushed to the far edge (same overflow family as Track B), and hovering it reveals nothing — no tooltip, no copy affordance. Constrain the value cell (`min-w-0` + truncate/wrap), and extend the existing "copy response body" icon pattern to header rows (request and response) so truncated values are both readable and copyable.
- `[x]` **Response Headers row-height inconsistency.** Long values (`Report-To` and similar CSP/NEL headers) wrap to two lines while every sibling row stays single-line, breaking the table's rhythm. Truncate + hover-tooltip to match the request Headers tab's own pattern.
- `[x]` **Unlabeled second dot on open tabs.** Next to the labeled amber "unsaved changes" dot (has a tooltip), a second plain `bg-yellow-400` dot renders with no `title`/`aria-label` anywhere — no way for a user to learn what it means. Document it via `title`/`aria-label`, or remove it if redundant with the amber dot.
- `[x]` **Raw response body word-breaks mid-word at narrow widths.** At 1280×800 the Raw response view splits words mid-character (`"...could not be fo` / `und."`) instead of wrapping at whitespace — a readability regression versus the otherwise-strong Pretty (collapsible tree) view. Prefer `break-words`/`overflow-wrap: anywhere` semantics that break between tokens.
- `[ ]` **Base-URL prefix vs. header column alignment.** With Track A shrinking the URL bar prefix, re-verify the execution row and the headers/params grid still align cleanly in both themes.
- `[x]` **Light-theme pass.** All Track A–C surfaces re-checked in light mode (`docs/rules/postman-ui.md`: "Both themes must meet contrast and density requirements"). Code-level audit (live Playwright re-check blocked — browser locked by another concurrent MCP session, same blocker as Track B): fixed resting-state `text-{color}-400` usages with no light-mode contrast pairing across Track A–C surfaces (`EndpointSummaryCard.tsx` auth/contract-health, `CurlImportDialog.tsx` auth-type badge, `ContractView.tsx` annotated example, `WorkspacePage.tsx` empty-state feature icons, `DTOManager.tsx`/`ResourceFieldManager.tsx`/`ResourceFormModal.tsx` error text, `InheritanceMatrix.tsx`/`ResourceContractTree.tsx`/`CreateDTOFromBodyDialog.tsx` field-type colors) — all converted to the existing `{color}-600 dark:{color}-400` pattern already used elsewhere in the codebase (`URLBar.tsx` chips, `MembersTab.tsx`). `URLBar.tsx` itself was already theme-safe. Transient hover-only red states (delete icons) were left untouched — pervasive app-wide convention, out of this track's scope.
- `[ ]` **Protect, don't regress.** The hover-to-reveal row actions on endpoint rows (`opacity-0 group-hover:opacity-100`) and the collapsible JSON tree in the response Pretty view are already Postman-grade — confirmed independently on the second pass. No task in this phase should touch their mechanics; flag in review if a change incidentally does.

---

## 🚧 Scope Boundaries

**In Scope:**
- All of Tracks A–E — presentation, onboarding clarity, inference exposure, and import path/base normalization.
- Reuse of existing inference (`inferFieldType`/`extractDTOFields`) and existing tooltip/chip patterns — no new inference engine, no new component library.

**Out of Scope (defer / backlog):**
- Full inline-`{{baseUrl}}`-chip refactor of the URL bar (Track A design note) — ships only if the pragmatic collapse lands with room to spare; otherwise Phase 6+ polish.
- Any change to *how* requests are dispatched (that is Phase 5.8 — proxy / Electron passthrough). 5.9 changes only how requests are read and built.
- New contract capabilities (nested-resource inference depth, enum detection, validation-rule authoring UX beyond what exists) — Phase 6.
- OAuth2 import handling — remains in `docs/backlog.md`.
- Concurrency / scenario-suite / assertion-engine surfaces — Phase 6, hard stop.

---

## 🗓️ Demo-Day Triage (one-shot constraint)

You demo tomorrow; this is a full phase plan, not all shippable overnight. If you can only touch a few things first, in priority order:

1. **Track B (cURL modal containment)** — smallest, fully contained fix; the overflow is the most obviously "broken"-looking thing a viewer will notice. Highest visibility-to-effort ratio. It's also the file you're actively mid-editing, so this is the first thing to close.
2. **Track E's two [DEMO-CRITICAL] items (Save Auth button clip, folder collapsed affordance)** — same "visibly broken" severity class as Track B, both single-component contained fixes.
3. **Track A, first two checkboxes (collapse base URL to a chip + de-dup display)** — directly the thing you flagged; makes the core Run screen read correctly on your real API.
4. **Track C guided empty state + "Generate from body"** — if there's time, this is what makes the *differentiator* not feel like homework. Even just the plain-language framing + one inference button changes the first impression.
5. Track A's remaining checkboxes, Track D, and Track E's remaining polish — real, but least likely to surface in a scripted demo; safe to schedule after.

---

## 🎯 Phase 5.9 Definition of Done

**Track A — URL Bar**
- `[x]` Base URL renders as a compact, hover-expandable chip visually distinct from `{{var}}` chips; path input reclaims the freed width
- `[x]` No duplicated base/path segment on screen for imported endpoints; effective full URL confirmable

**Track B — cURL Modal**
- `[x]` Preview panel and footer stay inside the dialog chrome at the audited payload size, in both themes and at a narrow viewport (implemented; live visual re-check pending — see track note)
- `[x]` Long values/body wrap or scroll internally (`min-w-0` / `table-fixed` in place); modal width is content-independent

**Track C — Contract Onboarding**
- `[x]` Request schema can be inferred from the request body (and response→resource symmetry) in one action
- `[x]` Every Postboy-native term shows a Postman-speak subtitle on first contact
- `[x]` Empty Contract tab is a guided state with real actions, not a lone button in dead space
- `[x]` Post-response opportunistic (dismissible) nudge to save the contract; Run remains fully usable without opening Contract
- `[x]` No empty `0 fields` DTO dead-end

**Track D — Import Fidelity**
- `[x]` Layered collection imports to non-overlapping base + relative paths; `{{baseUrl}}` recognized; re-import doesn't double the prefix
- `[x]` `importPostman.test.ts` covers the layered/overlap/re-import cases

**Track E — Polish**
- `[x]` [DEMO-CRITICAL] Save Auth button no longer visually clipped
- `[x]` [DEMO-CRITICAL] Collapsed folders show a persistent chevron + folder icon
- `[ ]` Header value overflow contained with copy/reveal affordance; alignment holds post-Track-A; light-theme pass done
- `[x]` Response Headers row heights consistent; unlabeled tab dot resolved; raw response body wraps at whitespace, not mid-word
- `[ ]` Hover-reveal row actions and Pretty-view JSON tree unregressed

**Code Quality**
- `[x]` All checks pass: `npm run lint`, `tsc --noEmit`, `vitest run`
- `[ ]` New/changed UI covered per `docs/rules/testing.md` (5-state frontend coverage where applicable)
- `[ ]` No violations of `docs/rules/postman-ui.md` color semantics or `docs/rules/frontend.md` state-ownership tiers

---

## 📎 Design Principles Applied (why these choices)

1. **Reads in Postman's vocabulary first, Postboy's second.** Never show a native term (DTO, Resource, drift) alone on first contact — always pair it with the thing a Postman user already understands.
2. **The data already exists — don't ask the user to retype it.** Request body, live response, and imported examples are payloads Postboy already holds; every contract should be inferable from one of them.
3. **Progressive disclosure.** Run is fully usable with zero contract knowledge. Contract value is offered *by doing* (after a response), never as a wall on an empty tab.
4. **Nothing crosses its own border.** Every panel, modal, and cell contains its content — `min-w-0`, `table-fixed`, internal scroll — because spillover reads as "broken" regardless of correctness.
5. **Compact but never cryptic** (`docs/rules/postman-ui.md`). Density is the house style; abbreviate the base URL, but keep its full value one hover away.
6. **Protect existing strengths.** The hover-to-reveal row actions and the response Pretty-view JSON tree already match Postman-grade UX — cleanup elsewhere in this phase must not regress either.
