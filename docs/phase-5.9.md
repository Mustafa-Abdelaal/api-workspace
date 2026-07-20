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

**Third audit pass** (Playwright, `localhost:5174`, same RX project + a disposable scratch endpoint against `httpbin.org`, 1440×900 + 900×600, dark + light, logged in as the seeded `test@example.com` user): a fresh black-box walkthrough (login → environments/variables → send → response → contract → history/examples → profile → theme → min-window resize), followed by a source-level trace of every finding to confirm root cause before writing anything down. This pass produced Tracks F–L below. One finding upgraded from "UX polish" to "functional bug" during the source trace: the dedicated Base URL field in the Variables panel writes a variable key that the request-execution engine never reads (Track H). All file/line citations in Tracks F–L were read directly from the working tree, not inferred from screenshots.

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

### Track F — Credential Exposure: Bearer Token Masking

**Current state:** `HeadersEditor.tsx` (lines 71–95) renders the auth-derived `Authorization` header row — the account's real, live Personal Access Token, auto-injected whenever an endpoint's auth type is Bearer — as fully unmasked plaintext:

```tsx
// frontend/src/features/request/components/HeadersEditor.tsx, line 85
<span className="truncate">{authHeaderRow.value}</span>
```

The only privacy affordance is a 9px `Lock` icon (line 93, `<Lock size={9} .../>`) with an `aria-label="Auth-derived header"` — it does not mask anything, it is purely decorative/informational. This is confirmed reproducible: open any endpoint with Bearer auth configured, click the Headers tab — the full token (e.g. `01kxp29kf2arzwx4gg9e7addsq|DhQPeBxewI29wyJIqAlxjcOX5sEf56xc0sF5afag2da4fb28`) is visible with no interaction required. Same exposure in both dark and light theme. **This is the single highest-risk item for a live/screen-shared demo** — anyone watching the screen (or a recording) can read and reuse a real credential.

**Precedent already in the codebase:** `frontend/src/pages/ProfilePage.tsx` already solves exactly this problem for the account's access token — it has a `showToken` boolean state, a computed `maskedToken` (`token.slice(0, 8) + '•'.repeat(24)`), and an `Eye`/`EyeOff` (lucide) toggle button. Reuse this pattern rather than inventing a new one.

**Target state:** the auth-derived Authorization value is masked by default everywhere it renders, with an explicit reveal toggle.

- `[ ]` **Mask the auth-derived header value by default.** In `HeadersEditor.tsx`, add local state `const [revealed, setRevealed] = useState(false)` inside the `HeadersEditor` component. When rendering `authHeaderRow.value` (line 85), if `!revealed`, show a masked form instead: keep the scheme word (`Bearer`, `Basic`) visible and replace the token/credential portion with `•` characters — e.g. `Bearer ${'•'.repeat(24)}` — never render the real value in the DOM text content when masked (do not just apply a CSS blur/obscure — the raw value must not be present as visible+selectable text, matching how `ProfilePage.tsx` computes `maskedToken` as an actual different string, not a style trick).
- `[ ]` **Add a reveal toggle.** Next to the existing `Lock` icon (line 88–94), add a small icon button using `Eye`/`EyeOff` from `lucide-react` (already imported/used in `ProfilePage.tsx` — same import path, same icon set) that flips `revealed`. `aria-label` must change with state: `"Show authorization value"` / `"Hide authorization value"`.
- `[ ]` **Copy button stays functional regardless of mask state.** The existing `<CopyValueButton value={authHeaderRow.value} />` (line 86) must keep copying the real, unmasked value even while `revealed` is `false` — masking is a *display* concern only, never pass a masked string into `CopyValueButton`.
- `[ ]` **Do not touch the project-default header rows or the free-form header rows** (lines 102–178 in the same file) — those are user-authored headers (Content-Type, Accept, or anything the user typed themselves), not injected credentials, and are explicitly out of scope for this track. Only the `authHeaderRow` block (lines 71–95) changes.
- `[ ]` **Verify in both themes.** The masked dots and the reveal icon must be legible in dark and light mode (reuse the icon's existing `text-yellow-600/50 dark:text-yellow-400/50` treatment already on the `Lock` icon at line 93, or match it).

**Guardrail:** this track touches exactly one file (`HeadersEditor.tsx`). Do not modify `authInjector.ts`, `useExecuteRequest.ts`, or anything that changes what is actually sent on the wire — the token must still be sent correctly; only its on-screen *display* changes.

---

### Track G — Response Viewer Defaults to Pretty, Not Raw

**Current state:** `frontend/src/components/response/ResponseViewer.tsx`, line 42:

```tsx
const [bodyMode, setBodyMode] = useState<BodyMode>('raw')
```

Every response opens on the **Raw** tab. Confirmed on a real request: a JSON response containing non-ASCII text (Arabic, in the audited case) renders on Raw as literal escape sequences — `حقل identifier مطلوب.` — because that is genuinely what the server sent (Raw is byte-faithful, which is correct behavior and must not change). Clicking "Pretty" (one click away, `ResponseBodyView.tsx`) decodes it correctly and renders a clean collapsible JSON tree. The only problem is which tab is selected **first**.

**Target state:** Pretty is the default view for any response; Raw remains one click away, unchanged, for anyone who needs wire-exact bytes.

- `[ ]` **Flip the default.** In `ResponseViewer.tsx` line 42, change `useState<BodyMode>('raw')` to `useState<BodyMode>('pretty')`.
- `[ ]` **No other change needed for the JSON case.** `ResponseBodyView.tsx` already handles `pretty` correctly (attempts `JSON.parse`, renders `JsonTreeNode` on success) — confirm this still renders correctly with the new default, no code change required there.
- `[ ]` **No other change needed for the non-JSON case.** `ResponseBodyView.tsx` lines 52–58 already fall back gracefully when `pretty` is selected but the body isn't valid JSON (shows a `"Could not parse response as JSON"` note + the raw text). This fallback already exists — defaulting to `pretty` does not require any new empty/error handling. Confirm this by sending a request that returns a non-JSON body (e.g. plain text or HTML) and checking the fallback still reads correctly.

**Critical guardrail — do not confuse this with the request Body editor.** There is a *second, unrelated* `bodyMode` concept in this codebase: `frontend/src/lib/store.ts` (`bodyModes: Record<string, 'form' | 'raw'>`, default `'raw'`) and `frontend/src/features/request/components/BodyEditor.tsx` control the **request** body's Form/Raw input toggle — a completely different feature (how you *type* a request body, not how a response is *displayed*). Do **not** change `store.ts`, `BodyEditor.tsx`, or `useExecuteRequest.ts` as part of this track. The only file to change is `ResponseViewer.tsx` line 42. If uncertain which `bodyMode` you're looking at, check the import: the one to change imports `ResponseBodyView` and lives under `frontend/src/components/response/`.

---

### Track H — Base URL Environment Override: Key-Mismatch Bug + Discoverability

**Current state — this is a functional bug, not just a UX gap.** Two different parts of the codebase disagree on the variable key name used to override a project's base URL per environment:

1. **The request-execution engine** (`frontend/src/hooks/useExecuteRequest.ts`, lines 144–146) resolves the effective base URL like this:
   ```ts
   // Resolve base URL: env `baseUrl` variable takes precedence over project.base_url
   const envBaseUrl = flatVariableMap['baseUrl'] ?? ''
   const effectiveBase = envBaseUrl || projectBaseUrl
   ```
   It looks up the key **`baseUrl`** (camelCase).

2. **The dedicated "Base URL" field in the Variables panel** (`frontend/src/features/variables/components/GlobalVariablesPanel.tsx`, `ProjectTab` component, lines 108–123) — the polished, purpose-built UI with a `Globe` icon, an `Info` tooltip, and its own input — reads and writes a completely different key:
   ```ts
   // line 112
   const baseUrlVar = envVars.find((v) => v.key === 'base_url')
   // line 121
   createEnvVar.mutate({ key: 'base_url', value: trimmed })
   ```
   It uses **`base_url`** (snake_case). Its own tooltip (line 158) even tells the user `Referenced as {{base_url}} in the URL bar` — reinforcing the wrong key.

3. **The Project Settings caption** (`frontend/src/features/projects/components/tabs/OverviewTab.tsx`, line 96) correctly says `Override with environment variable baseUrl` (camelCase) — matching the execution engine, contradicting the dedicated UI in (2).

**Net effect, confirmed:** if a user finds and uses the *dedicated, most-discoverable* "Base URL" field in the Variables panel (Project tab) — the one an app is supposed to guide you toward — it silently does nothing, because it writes `base_url` while the engine only ever reads `baseUrl`. The override only works if a user manually adds a **generic** variable row (in the Environments tab's free-form key/value list, `EnvVariables` component in the same file) and happens to type the key exactly as `baseUrl` — which nothing in the UI tells them to do (the one place that *would* tell them, the dedicated field's tooltip, tells them the wrong key).

**Target state:** the dedicated Base URL field and the execution engine agree on one key, and that key is discoverable.

- `[ ]` **Fix the key mismatch — make `base_url` → `baseUrl` in exactly two places in `GlobalVariablesPanel.tsx`:**
  - Line 112: change `envVars.find((v) => v.key === 'base_url')` to `envVars.find((v) => v.key === 'baseUrl')`
  - Line 121: change `createEnvVar.mutate({ key: 'base_url', value: trimmed })` to `createEnvVar.mutate({ key: 'baseUrl', value: trimmed })`
  - Line 158 tooltip text: change `Referenced as {{base_url}} in the URL bar.` to `Referenced as {{baseUrl}} in the URL bar.`
  - Reasoning for picking `baseUrl` (not `base_url`) as the canonical key: it's what `useExecuteRequest.ts` already reads (do not touch that file — it's the "correct" side of the mismatch) and what `OverviewTab.tsx`'s existing caption already says. Changing the execution engine instead would be a larger, riskier change touching request-dispatch logic; changing the UI's key name is a 3-line, display-only fix.
  - **Do not change anything in `useExecuteRequest.ts` or `OverviewTab.tsx` for this item** — they are already correct and are the reference the other file must match.
- `[ ]` **Verify existing users aren't broken.** Anyone who already has an environment variable literally named `base_url` (snake_case) from using the buggy field before this fix will have it silently stop being read once the key changes. This is a one-time data correction, not a recurring risk — acceptable for a pre-launch phase, but call it out in the PR description so it isn't a surprise. No migration script needed (variables are just rows in a table the user can rename via the existing UI).
- `[ ]` **Regression check.** After the fix: create/activate an environment, use the dedicated Base URL field (Variables panel → Project tab) to set a value, then confirm a request sent while that environment is active actually resolves against the new base URL (the `effectiveBase` logic in `useExecuteRequest.ts:146` should now pick up `envBaseUrl` correctly). This exercises the full path end-to-end.
- `[ ]` **(Optional, low-risk, do only if time remains) New environments get a Base URL placeholder hint.** In `EnvironmentsTab` (`GlobalVariablesPanel.tsx`, around line 441, the "Add Environment" flow), no structural change is required — but consider whether the newly created environment should land with focus on/near the dedicated Base URL field (in the Project tab) rather than requiring the user to separately discover it. This is a nice-to-have; do not attempt this if it requires touching more than the initial-focus/scroll behavior.

**Guardrail:** this track's required scope is exactly 3 line-level string changes in one file (`GlobalVariablesPanel.tsx`). Resist the temptation to redesign the Base URL UX further (e.g. per-environment scaffolding, STG/prod templates) — that's a real idea but is out of scope here; note it in `docs/backlog.md` instead if it comes up.

---

### Track I — Contract Extraction: Nested-Field Limitation Messaging (copy-only)

**Current state:** Both `frontend/src/features/resources/components/ExtractResourceDialog.tsx` (lines 183–201) and `frontend/src/features/dtos/components/GenerateDTODialog.tsx` (lines 175–193) already detect and correctly handle nested objects/arrays in a response — they grey them out (`opacity-50`), make them unselectable, and show:
- a `title="Nested objects and arrays are not expanded in v1"` tooltip on each skipped row, and
- a caption below the field list: `"Nested objects and arrays are not expanded. Add them manually in the Contract tab."`

This is honest, already-shipped messaging, not a crash or silent data loss. The actual limitation — most real-world JSON APIs return nested data, so one-click contract generation only captures the flat top-level fields — is a real product gap, but **building real nested-field flattening/inference is out of scope for this phase** (it's a design + inference-engine change, not a UI fix, and belongs with the rest of "New contract capabilities" already listed under this doc's Scope Boundaries → Out of Scope).

**Target state (copy/positioning only — no inference logic changes):** a first-time user learns about this limitation *before* they start selecting fields, not only when they notice some rows are greyed out.

- `[ ]` **Move the explanatory caption above the field list, not only below it.** In both `ExtractResourceDialog.tsx` and `GenerateDTODialog.tsx`, when `skipped.length > 0`, render the existing caption text (`"Nested objects and arrays are not expanded. Add them manually in the Contract tab."`) once near the top of the fields section (immediately under the dialog's title/description, before the field checkboxes), in addition to (or instead of — either is acceptable) its current position below the list. Reuse the exact existing copy string — do not write new copy.
- `[ ]` **No other change.** Do not alter the `useMemo` field/skip computation, do not attempt to flatten nested keys, do not change what gets selected/submitted. This track is strictly moving/duplicating an existing, already-correct string for earlier visibility.

**Guardrail:** if implementing this requires touching the `fields`/`skipped` computation logic (the `useMemo` blocks) at all, stop — that means the scope has grown beyond what this track intends. Flag it instead of proceeding.

---

### Track J — Sidebar Delete Confirmation: Legible Label

**Current state:** `frontend/src/features/endpoints/components/EndpointRowDeleteConfirm.tsx`, line 23:

```tsx
<span className="flex-1 truncate text-red-300 font-mono">Delete "{endpointPath}"?</span>
```

`endpointPath` is passed in from `frontend/src/features/endpoints/components/EndpointRow.tsx`, line 43: `endpointPath={endpoint.path}` — i.e. this shows the endpoint's **URL/path**, not its display **name**. For an endpoint with a long or fully-qualified path (e.g. `https://httpbin.org/anything`), the confirmation truncates in the ~210px sidebar column to something like `Delete "https://http…` — the destructive-action prompt is illegible and doesn't identify *which* endpoint by the name the user actually recognizes it by.

For comparison, the equivalent project-level component already does this correctly: `frontend/src/features/projects/components/ProjectNavItemDeleteConfirm.tsx` takes a `projectName` prop and renders `Delete "{projectName}"?` — short, human-readable, no truncation problem. `EndpointRowDeleteConfirm` is the odd one out.

**Target state:** the sidebar delete confirmation identifies the endpoint by its human-readable name, matching the project-level pattern.

- `[ ]` **Change what's passed in, not just what's displayed.** In `EndpointRow.tsx` line 43, change `endpointPath={endpoint.path}` to pass the endpoint's name instead: `endpointName={endpoint.name || endpoint.path}` (fall back to `path` only if `name` is empty/null — check the `Endpoint` type in `frontend/src/types/endpoint.ts` to confirm the exact field name for the display name before wiring this up; it may be `name` or `label` depending on how endpoints without a custom name are handled elsewhere, e.g. `EndpointRow.tsx`'s own non-delete-confirm render branch below line 49 — match whatever field that branch already uses to show the endpoint's title in the row).
- `[ ]` **Rename the prop end-to-end for clarity.** In `EndpointRowDeleteConfirm.tsx`, rename the prop `endpointPath: string` to `endpointName: string` (interface at line 4, and its one usage at line 23: `Delete "{endpointName}"?`). Rename consistently — do not leave a mismatched prop name vs. variable name.
- `[ ]` **Keep the existing `truncate` + `flex-1` styling** (line 23) — it's still needed as a safety net for very long custom names, but a short human name is far less likely to hit it than a full URL was.
- `[ ]` **Do not touch `ProjectNavItemDeleteConfirm.tsx`** — it already does this correctly and is the reference pattern for this fix, not a target.

---

### Track K — Endpoint "History" Tab: Correct the Scope or Relabel It

**Current state:** Opening a specific endpoint's own **History** tab (`RequestJournal.tsx`) shows a **global, cross-project, cross-endpoint** feed — not that endpoint's history. Confirmed: with the `dashboard` endpoint's History tab open, the list showed a login call, a `dog.ceo` API call, and calls to an unrelated scratch endpoint — none of them requests to `dashboard` itself.

Root cause: `RequestJournal.tsx` line 15 reads `const entries = useJournalStore((s) => s.entries)` — the entire, unfiltered journal. It does accept an `endpointId` prop (line 10, threaded down to `JournalRow`), but `JournalRow` only uses it for a "load into run" action, never to filter the list. The underlying store (`frontend/src/stores/journalStore.ts`) is a single flat, persisted array with **no project or endpoint linkage at all**. The entry type (`frontend/src/types/execution.ts`, lines 20–30, `JournalEntry`) carries `endpointName: string | null` but no `endpointId` and no `projectId` — so true per-endpoint filtering isn't possible without a data-model change.

**Target state — pick the low-risk fix; the full filtering fix is a stretch item with an explicit warning below.**

- `[ ]` **Primary fix (required): relabel so the scope is honest.** Wherever the endpoint-level History tab's header renders "History" (the `standalone` branch of `RequestJournal.tsx`, line 24, and the non-standalone branch, line 64), change the label to make clear this is workspace-wide, not endpoint-specific — e.g. `"All Requests"` or `"Recent Activity"`. Keep the `({entries.length})` count and `Clear` button exactly as they are; only the label text changes.
- `[ ]` **Primary fix (required): add date context to timestamps.** `JournalRow.tsx` currently renders a time-only timestamp (e.g. `08:38:38`), which is ambiguous once entries span more than one day (already true in the audited data — entries ranged over several days with only time-of-day shown). Find where `entry.timestamp` is formatted in `frontend/src/components/journal/JournalRow.tsx` and extend the format to include the date when the entry is not from today (e.g. `"Jul 19, 21:12"` vs. just `"08:38"` for today's entries) — a simple same-day check against `new Date()` is sufficient, no new library needed.
- `[ ]` **Stretch fix (optional — do only if the primary fixes are done and verified working): scope entries to the current project.** `useExecuteRequest.ts` already receives a `projectId` option (line 34, threaded through from callers) at the exact point `addEntry` is called (line 178) — this is the cheapest available scoping signal, already in scope at the call site. If attempting this:
  1. Add `projectId: string | null` to the `JournalEntry` type (`types/execution.ts`).
  2. Pass `projectId` into the `addEntry(...)` call in `useExecuteRequest.ts` (line 178) and the equivalent call in `CurlImportDialog.tsx` (line 126) — check what project context is available at that second call site before assuming it's the same shape.
  3. Filter `entries` in `RequestJournal.tsx` by the currently-selected project before rendering.
  - **Explicit warning:** `journalStore.ts` is `persist`-backed (zustand `persist` middleware, `name: 'request-journal'`, writes to `localStorage`). Existing users already have entries persisted **without** a `projectId` field. Adding a required field without a fallback will make old entries silently disappear (if you filter strictly) or crash on render (if code assumes the field always exists). If you do this, every read of `entry.projectId` must tolerate `undefined` (treat old entries as always-visible, or filter them into a fallback "unscoped" bucket) — do not assume the field is always present.
  - **If the stretch fix feels risky or the warning above is unclear, stop after the two primary fixes.** A correctly labeled global history is a legitimate, shippable outcome on its own.

---

### Track L — Profile Page: Reduce Dead Space (cosmetic-only; do not change routing)

**Current state:** `/profile` is a fully separate top-level route (`frontend/src/App.tsx`, line 26), rendered outside the `WorkspacePage` shell entirely — it has its own lightweight header bar (`ProfilePage.tsx` line 76) instead of the workspace's `TopBar` (no environment selector, no theme toggle, no variables panel access from here), which is a real architectural inconsistency versus Project Settings (`ProjectSettingsView.tsx`, which correctly opens *inside* the workspace's own tab strip). **Fixing that inconsistency — moving Profile into the in-workspace tab system — is a larger refactor (routing + shared layout state) and is explicitly out of scope for this track**; it's a good idea for a future phase, not a low-risk change to make right now.

The narrower, safe problem this track fixes: `ProfilePage.tsx` line 87 caps its content at `max-w-lg` (512px) centered via `mx-auto` on a `min-h-screen` root. On a typical desktop viewport (1440px+) this leaves roughly 900px of empty space on either side — the page reads as an unstyled placeholder rather than part of the product.

**Target state:** the existing single-column form gets more breathing room, without touching routing, data flow, or the header bar.

- `[ ]` **Widen the content column.** In `ProfilePage.tsx` line 87, change `max-w-lg` to `max-w-2xl`. This is a single Tailwind class change — verify visually afterward that the existing form fields (`Input`, `Textarea`, etc. — all already full-width within their container via existing classes) still look proportionate and don't stretch awkwardly; if the wider single column looks too sparse, `max-w-xl` is an acceptable smaller step instead of `max-w-2xl` — use judgment on the actual rendered result, but do not go wider than `max-w-2xl`.
- `[ ]` **Do not restructure into multiple columns.** A responsive two-column layout (e.g. Account+Password beside My Projects+Access Token) would look better but requires re-flowing the existing sections and is a larger visual change — leave it as a single column, just wider. Note it as a future idea if it comes up, don't build it now.
- `[ ]` **Do not touch `App.tsx` routing, `TopBar.tsx`, or `WorkspacePage.tsx`.** This track is exactly one class-name change in `ProfilePage.tsx`. The shell-consistency question (Profile vs. Project Settings) is a separate, larger conversation — flag it in `docs/backlog.md` if not already tracked, but do not attempt the routing/shell unification here.

---

### Track M — Login Screen Branding (cosmetic-only, shared component)

**Current state:** `frontend/src/components/auth/AuthLayout.tsx` — shared by both `LoginPage.tsx` and `RegisterPage.tsx` — renders a single centered wordmark (`POSTBOY`, uppercase, tracked-out) above a 340px-wide form column, on an otherwise fully empty viewport (`pt-[15vh]` on a `min-h-screen` background). At 1440×900 this is a small card adrift in a large black void with no illustration, no product framing — the weakest first impression in the app.

**Target state:** low-effort, low-risk improvement to the same component — this is intentionally a small ask, not a redesign.

- `[ ]` **Add a one-line subtitle under the wordmark.** In `AuthLayout.tsx`, below the existing `<span>` wordmark (inside the same `<div className="mb-7 flex flex-col items-center gap-1">`), add a short muted subtitle, e.g. `<span className="text-xs text-muted-foreground">Contract-first API workspace</span>` (or similarly short copy — confirm exact product tagline with the user if one already exists elsewhere, e.g. `docs/product-vision.md`, rather than inventing new marketing copy). This is a one-element addition, not a restructure.
- `[ ]` **Do not add illustrations, background imagery, or gradients.** Keep it to typography — consistent with the rest of the app's minimal, information-dense visual language (`docs/rules/postman-ui.md`). A bigger visual treatment is a legitimate idea but needs design sign-off first; out of scope here.
- `[ ]` **Verify both `LoginPage.tsx` and `RegisterPage.tsx`** pick up the change automatically (both already consume the shared `AuthLayout` — confirm neither has its own duplicate header that would now look redundant).

---

## 🚧 Scope Boundaries

**In Scope:**
- All of Tracks A–M — presentation, onboarding clarity, inference exposure, import path/base normalization, credential-display safety, response-viewer defaults, the base-URL key-mismatch bug, and the remaining third-pass polish items.
- Reuse of existing inference (`inferFieldType`/`extractDTOFields`), existing tooltip/chip patterns, and existing masking patterns (`ProfilePage.tsx`'s token reveal) — no new inference engine, no new component library, no new masking mechanism invented from scratch.

**Out of Scope (defer / backlog):**
- Full inline-`{{baseUrl}}`-chip refactor of the URL bar (Track A design note) — ships only if the pragmatic collapse lands with room to spare; otherwise Phase 6+ polish.
- Any change to *how* requests are dispatched (that is Phase 5.8 — proxy / Electron passthrough). 5.9 changes only how requests are read and built.
- New contract capabilities (nested-resource inference depth, enum detection, validation-rule authoring UX beyond what exists) — Phase 6. Track I is copy-only and does not build nested flattening.
- OAuth2 import handling — remains in `docs/backlog.md`.
- Concurrency / scenario-suite / assertion-engine surfaces — Phase 6, hard stop.
- Profile page's full in-workspace-shell migration (Track L design note) — the routing/layout unification with `ProjectSettingsView.tsx` is real but larger than a cosmetic fix; note in `docs/backlog.md` if not already tracked.
- True per-endpoint History filtering (Track K stretch item) — only attempt after the two required Track K fixes are done and verified; otherwise defer.
- Per-environment Base URL scaffolding/templates (STG/local starter values) — Track H fixes the key-mismatch bug and stops there; broader environment-scaffolding UX is a backlog idea.

---

## 🗓️ Demo-Day Triage (one-shot constraint)

You demo tomorrow; this is a full phase plan, not all shippable overnight. If you can only touch a few things first, in priority order:

1. **Track F (Bearer token masking)** — highest-risk item in the *entire* document, added on the third pass. A live, reusable credential sits unmasked on screen by default; on a screen-shared demo this is a real leak, not just a rough edge. Smallest possible fix (one file, reuses an existing pattern from `ProfilePage.tsx`) for the highest severity. Do this first, before anything below.
2. **Track B (cURL modal containment)** — smallest, fully contained fix; the overflow is the most obviously "broken"-looking thing a viewer will notice. Highest visibility-to-effort ratio. It's also the file you're actively mid-editing, so this is the first thing to close.
3. **Track E's two [DEMO-CRITICAL] items (Save Auth button clip, folder collapsed affordance)** — same "visibly broken" severity class as Track B, both single-component contained fixes.
4. **Track G (response defaults to Pretty)** — one line (`ResponseViewer.tsx:42`), directly fixes the "why is my Arabic text broken" first impression; near-zero risk given the existing fallback path is already correct.
5. **Track J (delete-confirmation label)** — one small prop rename; fixes an illegible destructive-action prompt that's easy to trigger by accident during a live walkthrough.
6. **Track A, first two checkboxes (collapse base URL to a chip + de-dup display)** — directly the thing you flagged; makes the core Run screen read correctly on your real API.
7. **Track C guided empty state + "Generate from body"** — if there's time, this is what makes the *differentiator* not feel like homework. Even just the plain-language framing + one inference button changes the first impression.
8. **Track H (Base URL key-mismatch bug)** — a real functional bug, but lower demo-visibility than the items above *unless* you specifically plan to demo the dedicated Base URL field in the Variables panel — if that's part of the walkthrough, move this up before Track A.
9. Track A's remaining checkboxes, Track D, Track K, Track L, Track M, and Track E's remaining polish — real, but least likely to surface in a scripted demo; safe to schedule after.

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

**Track F — Credential Masking**
- `[x]` [DEMO-CRITICAL] Auth-derived Authorization header value masked by default in `HeadersEditor.tsx`, with a working reveal toggle and unaffected copy-to-clipboard
- `[x]` Project-default and free-form header rows unchanged (out of scope, confirmed untouched)

**Track G — Response Viewer Defaults**
- `[x]` `ResponseViewer.tsx` opens on Pretty by default; Raw remains one click away and unchanged
- `[x]` Non-JSON response fallback confirmed still correct; request-side `bodyMode` (Form/Raw) confirmed untouched

**Track H — Base URL Key-Mismatch Bug**
- `[x]` `GlobalVariablesPanel.tsx`'s dedicated Base URL field reads/writes `baseUrl` (camelCase), matching `useExecuteRequest.ts`'s resolution logic
- `[x]` End-to-end verified: setting the field in an active environment actually changes the resolved request URL

**Track I — Nested-Field Messaging**
- `[ ]` Existing "not expanded" caption also shown above the field list in both `ExtractResourceDialog.tsx` and `GenerateDTODialog.tsx`; no inference-logic changes made

**Track J — Delete Confirmation Legibility**
- `[ ]` Sidebar endpoint delete confirmation shows the endpoint's name, not its path/URL; `ProjectNavItemDeleteConfirm.tsx` untouched (already correct)

**Track K — History Scope**
- `[ ]` Endpoint-level History tab relabeled to reflect its true (workspace-wide) scope
- `[ ]` Journal timestamps show a date for entries not from today
- `[ ]` (Optional) Project-scoped filtering implemented only if the persisted-storage backward-compatibility warning was followed

**Track L — Profile Page Dead Space**
- `[ ]` Profile content column widened (`max-w-lg` → `max-w-xl`/`max-w-2xl`); routing and header bar untouched

**Track M — Login Branding**
- `[ ]` One-line subtitle added under the wordmark in `AuthLayout.tsx`; both Login and Register pick it up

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
