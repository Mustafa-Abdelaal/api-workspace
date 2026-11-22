# Postman UI Design Rules

Owns layout principles, density sizing, color semantics, the icon system and interaction patterns. The visual system — palettes, typography, elevation, shapes, component styling, the "dense instrument, not SaaS" direction — is `DESIGN.md`; theme mechanics and the Tailwind/shadcn constraint are `docs/rules/frontend.md`.

---

## Layout Principles

- Compact spacing throughout
- Strong panel boundaries with minimal decorative noise
- Scroll inside panels, not the page shell
- Tight grouping with clear separation between panels
- Fixed-height top bar (bordered)
- Fixed-height tab bar (bordered)
- Resizable sidebar (scrollable)
- Flexible content area — no page-level scroll

---

## Sizing Conventions

| Element | Class |
|:---|:---|
| Top bar, tab bar | `h-9` |
| Base URL chip (composer) | `h-9` |
| View mode tab strip | `h-8` |
| Dense inputs | `h-7` or `h-8` |
| Small action buttons | `h-7 px-3 text-xs` |
| Icon-only buttons | `h-7 w-7 p-0` |
| Tree rows (sidebar, field rows) | `h-7` |
| Smallest icon-only row actions (endpoint/folder row hover clusters, JSON tree leaf actions) | `h-6 w-6 p-0` |
| Section labels | `text-[10px] uppercase tracking-wide text-muted-foreground` |

---

## Color Semantics

Keep semantic meaning stable. Do not invent new meanings for these colors.

### HTTP Methods
- GET → blue
- POST → green
- PUT → yellow
- PATCH → orange
- DELETE → red

### Status Codes
- 2xx → green
- 3xx → blue
- 4xx → yellow
- 5xx → red

### Field Types and Presence
- A field's type (`string`, `integer`, …) is metadata, not a state: plain mono `text-muted-foreground`, never hue-coded (2026-10-04 Contract tab redesign — the old blue/orange/yellow/purple/green map competed with the brand accent and repeated what the word already says).
- A nested Resource reference renders in `text-foreground` with a lucide `Box` icon, so structure is what the eye finds.
- Presence is a neutral word tag from `FieldFlags` (`features/fields/components/FieldFlags.tsx`) — never a dot, a `req`/`null` column or a `—`. Request fields tag `required`; response fields tag `optional` (the key may be missing); either side tags `nullable`.
- Every contract field row shares `FIELD_ROW_GRID` (`fieldFormUtils.ts`): name · type · presence · details · actions, with nesting indented inside the name cell.

Small status text on light uses `-700` with a `dark:-400` pair (review rule A11Y-01) and is never opacity-faded (A11Y-02).

### Contract Health
- Valid (0 drift violations) → green (`text-green-700 dark:text-green-400`)
- Drift violations present → yellow (`text-yellow-700 dark:text-yellow-400`)
- Resource linked but not yet run ("Not yet validated") → muted (`text-muted-foreground`)
- Response not evaluated (request failed, contract not loaded, or a body that isn't JSON — "Not checked against the contract — …") → muted with `ShieldOff`; never green
- No resource linked → no health line at all (deliberately invisible; the Response Resource column already says "None linked")

### Authentication
- Auth required (any type; label from `AUTH_TYPE_DISPLAY`) → yellow (`text-yellow-700 dark:text-yellow-400`)
- None / Public → muted (`text-muted-foreground`)

---

## Icon System

**Library:** `lucide-react` exclusively, one stroke weight. No other icon libraries, no emoji, no UTF-8 character buttons.

| Context              | Icon                                                              |
|:---------------------|:------------------------------------------------------------------|
| Edit action          | `<Pencil size={11} />`                                            |
| Delete action        | `<Trash2 size={11} />`                                            |
| Close / remove       | `<X size={10} />` (tabs), `<X size={12} />` (panels)              |
| Add / create         | `<Plus size={11–13} />`                                           |
| New folder           | `<FolderPlus size={12} />`                                        |
| Variables panel      | `<Braces size={14} />`                                            |
| Expand / collapse    | `<ChevronDown />` / `<ChevronRight />`                            |
| Projects section     | `<FolderKanban size={11} />`                                      |
| Endpoints section    | `<Globe size={11} />`                                             |
| Run tab              | `<Play size={11} />`                                              |
| Contract tab         | `<FileCode2 size={11} />`                                         |
| Examples tab         | `<BookOpen size={11} />`                                          |
| History tab          | `<Clock size={11} />`                                             |
| DTO / Request Schema | `<FileCode2 size={10–12} />`                                      |
| Response Resource    | `<Layers size={10–12} />`                                         |
| Authentication       | `<Lock size={10} />` (required) / `<Unlock size={10} />` (public) |
| Contract valid       | `<ShieldCheck size={11–14} />` (green)                            |
| Drift violations     | `<AlertTriangle size={11–14} />` (yellow)                         |
| Not yet validated    | `<Shield size={11–14} />` (muted)                                 |
| Request failed       | `<ShieldOff size={12} />` (muted)                                 |
| Import collection    | `<Upload size={14} />` (TopBar)                                   |

---

## Contract Identity Patterns

### EndpointSummaryCard

The metadata strip in the **Run** view only (not Contract/Examples/History). In Run it is always visible — never hidden or collapsed, only visually quieted.

- Three columns: **Request Schema** (DTO name · N fields, or "None defined") │ **Response Resource** (name, `↳` parent chain, N fields, a line naming the shape only for a list or paginated response — the plain single object is never spelled out — or "None linked"; a grey shield icon with the tooltip "Not yet validated" sits beside the column label until the first Send) │ **Authentication** (type label or None / Public; an `inherit` endpoint shows the project default it resolves to as "<Type> · inherited" / "None · inherited", or a bare "Inherited" while the project loads); then, once a request has run, a contract-health line (valid / drift / request failed / contract not loaded / not checked because the body isn't JSON — icons and colors above), omitted when no resource is linked or before the first Send.
- Surface: `bg-muted/10`, `border-b border-border/60`, `px-3 py-1.5`.
- Visual styling: `DESIGN.md` Components → Metadata strips. Data wiring: `docs/rules/frontend.md` EndpointSummaryCard Rules.

### Run = Discovery, Contract = Editing

- **Run view** shows: DTO name, resource name, auth, contract health. All read-only, all discoverable without navigation.
- **Contract tab** shows: DTO field editor (add/edit/delete fields), Response Resource inheritance tree (read-only display). This is the editing surface.
- The user should never need to open the Contract tab just to understand what the endpoint expects.

### Response Section

Three sub-tabs: `Body | Headers (N) | Validation`

- **Validation tab** appears only when a resource is linked to the endpoint.
- Validation tab label shows: violation count badge (yellow) if > 0, ShieldCheck icon (green) if 0 and run.
- DriftReport lives exclusively in the Validation tab — never inline in the Body tab.

### Tab Bar Execution Dot

6×6px dot appended to each open endpoint tab chip (`TabBar.tsx`):
- Unsaved changes → amber `bg-amber-700 dark:bg-amber-400` (draft differs from saved)
- No execution dot if the tab has not been executed yet
- Green `bg-green-500` on 2xx, blue `bg-blue-400` on 3xx, yellow `bg-yellow-400` on 4xx
- Red `bg-red-500` on 5xx response or network error
- Pulsing muted `bg-muted-foreground animate-pulse` while loading

---

## Layout Shell

Top to bottom: **TopBar** (`h-9`) → **TabBar** (`h-9`) → endpoint **view strip** (`h-8`: Run/Contract/Examples/History plus description and save status) → **EndpointSummaryCard** (Run only) → request composer → sub-tabs. Left: resizable sidebar (Projects → Folders → Endpoints); right: Variables panel. Band order and the "no new full-width row" rule: `DESIGN.md` Layout. Resize and collapse mechanics: `docs/rules/frontend.md`.

---

## Form-First Input Principle

No authoring surface in this app requires the user to hand-type JSON by default — not the request body, not scenario step assertions, not any future feature that captures structured data. This applies everywhere, not just the Scenario Suite.

- **Default view is always a fixed-option UI**: key/value rows for objects (a `Form` mode, matching `BodyEditor.tsx`/`FormBodyEditor.tsx`/`StepBodyRows.tsx`), type/operator/value pickers for rule-like data (matching `StepAssertionsEditor.tsx` — `Select` for type and operator, plain `Input` for the value, never a free-text expression field).
- **Raw/JSON is always secondary, explicit, and opt-in** — a `Form | Raw` toggle strip (on a body it reads `Fields | Raw`, and `Fields | Urlencoded | Raw` in the request editor, so a Postman user does not take Form for form-data) (two `h-5`/`h-6` buttons, `role="tablist"`/`role="tab"`, left button rounded-l, right rounded-r, active state `bg-muted/60 text-foreground`) sits directly above the field, defaulting to `Form`. Label the toggle's tablist by what it controls (e.g. `aria-label="Body input mode"`, `"Assertions input mode"`) so multiple toggles in the same card/form are distinguishable by screen readers and by tests (`within(getByRole('tablist', {name: ...}))`).
- **Form holds typed values, not just text.** A Form row's **Sent as** select (Text, Number, True/false, Empty (null), List, Object) decides what that row is sent as, so a JSON body round-trips through Form unchanged and nobody needs Raw to send a number. Anything that seeds a body (import, sync, history, example) opens in Form; only a body rows can't hold opens in Raw (`defaultBodyMode()`).
- **Form is the source of truth while active**: row edits serialize into the underlying JSON text immediately (not only on toggle) — e.g. `StepBodyRows`'s `onChange` recomputes `bodyText` on every row change — so submit/dry-run/validation logic never needs to know which mode authored the value.
- **Switching Raw → Form re-parses best-effort**; switching Form → Raw serializes current rows. In the main request builder, switching back to Form keeps the rows only while the Raw text is unchanged and re-reads them when it was edited (`setBodyMode`); the Scenario step editor still preserves its existing rows rather than re-parsing Raw edits — a deliberate, accepted trade-off there, not a bug.
- **Never introduce an expression/scripting field** (e.g. a free-text "assertion expression" input) as an alternative to Raw JSON — that would violate the Flat Assertion Constraints / no-scripting-engine guardrail (ADR `docs/decisions/002-scenario-suite-step-schema.md`). The only two authoring modes are fixed-option rows and structured JSON; there is no third, more powerful mode.
- This principle governs new UI, not a mandate to retrofit every existing raw-text field in one pass — apply it when building or materially reworking an authoring surface.
