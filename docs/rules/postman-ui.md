# Postman UI Design Rules

## Visual Goal

Build a dense, utility-first, developer-oriented interface that immediately communicates **"Contract-First API Workspace"** — not a generic API tester.

The target feel: Postman-like execution workspace + IDE-style contract panels. Not a marketing dashboard, not an airy SaaS UI.

---

## Layout Principles

- Compact spacing throughout
- Strong panel boundaries with minimal decorative noise
- Scroll inside panels, not the page shell
- Tight grouping with clear separation between panels
- Fixed-height top bar (bordered)
- Fixed-height tab bar (bordered)
- Fixed-width sidebar (scrollable)
- Flexible content area — no page-level scroll

---

## Theme

- **Dark mode is default.** All components must read well against near-black backgrounds.
- **Light mode must be supported** (added Phase 4). Both themes must meet contrast and density requirements.
- Use Tailwind's `dark:` variant system with a class toggled on `<html>`. Persist preference to `localStorage`.
- Never hardcode colors in one-theme-only patterns. Every surface must work in both themes.

---

## Typography

Use **monospace** for:
- URLs and paths
- HTTP methods (GET, POST, etc.)
- JSON payloads
- Header keys and values
- Status codes
- Field names in contract tables
- Resource/DTO names in the EndpointSummaryCard

Use **sans-serif** for:
- General prose labels
- Section headers
- Button text
- Error/warning messages

---

## Sizing Conventions

| Element | Class |
|:---|:---|
| Top bar, tab bar | `h-9` |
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

### Field Types
- string → blue
- integer / number → orange
- boolean → yellow
- array / object → purple
- enum → green

### Contract Health
- Valid (0 drift violations) → green (`text-green-400`)
- Drift violations present → yellow (`text-yellow-400`)
- No resource linked / not yet run → muted (`text-muted-foreground/60`)

### Authentication
- Bearer Token required → yellow (`text-yellow-400`)
- None / Public → muted (`text-muted-foreground/60`)

---

## Icon System

**Library:** `lucide-react` exclusively. No other icon libraries. No UTF-8 character buttons.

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
| Resources section    | `<Layers size={11} />`                                            |
| Run tab              | `<Play size={11} />`                                              |
| Contract tab         | `<FileCode2 size={11} />`                                         |
| Examples tab         | `<BookOpen size={11} />`                                          |
| History tab          | `<Clock size={11} />`                                             |
| DTO / Request Schema | `<FileCode2 size={10–12} />`                                      |
| Response Resource    | `<Layers size={10–12} />`                                         |
| Authentication       | `<Lock size={10} />` (required) / `<Unlock size={10} />` (public) |
| Contract valid       | `<ShieldCheck size={11–14} />` (green)                            |
| Drift violations     | `<AlertTriangle size={11–14} />` (yellow)                         |
| No resource linked   | `<Shield size={11–14} />` (muted)                                 |
| Import collection    | `<Upload size={14} />` (TopBar)                                   |

---

## Contract Identity Patterns

### EndpointSummaryCard

The persistent strip in Run view. Always visible when an endpoint tab is open. Never hidden.

Three column layout (separated by vertical dividers):

```
REQUEST SCHEMA          │  RESPONSE RESOURCE          │  AUTHENTICATION
FileCode2 icon          │  Layers icon                 │  Lock/Unlock icon
DTO name · N fields     │  ResourceName                │  Bearer Token
— None defined          │  ↳ ParentResourceName        │  None / Public
                        │  N fields                    │
                        │  — None linked               │
─────────────────────────────────────────────────────────────────────
ShieldCheck / AlertTriangle / Shield  Contract Health status
```

- Height: auto (min ~`py-2`)
- Background: `bg-muted/10`
- Border: `border-b border-border`
- Only shows in `Run` view mode — invisible in Contract/Examples/History tabs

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

6×6px dot appended to each open endpoint tab chip:
- No dot if tab has not been executed yet
- Green `bg-green-500` on 2xx response
- Yellow `bg-yellow-400` on 4xx response
- Red `bg-red-500` on 5xx response or network error
- Pulsing muted `bg-muted-foreground animate-pulse` while loading

---

## Layout Shell

```
┌─ TopBar (h-9) ─────────────────────────────────────────────────┐
│  API WORKSPACE  Contract-First    [env]  [↑Import]  [⚙]  user  Log out    │
├─ TabBar (h-9) ─────────────────────────────────────────────────┤
│  [GET Users ●]  [POST Login]  [DELETE /items/{id}]             │
├─ View Mode Strip (h-8) ─────────────────────────────────────────┤
│  ▶ Run  </> Contract  📖 Examples  🕐 History                   │
├─ EndpointSummaryCard (auto, Run mode only) ─────────────────────┤
│  REQUEST SCHEMA │ RESPONSE RESOURCE │ AUTHENTICATION            │
│  ─────────────────────────────────────────────────────────────  │
│  ✓ Contract Valid                                               │
├─ Main Content ─────────────────────────────────────────────────┤
│  ┌─ Sidebar ─────┐  ┌─ Center ──────────────────────────────┐  │
│  │ 🗂 PROJECTS   │  │  Request / Response / Validation       │  │
│  │ 🌐 ENDPOINTS  │  │                                        │  │
│  │ ⊞ RESOURCES   │  │                                        │  │
│  └───────────────┘  └────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────┘
```

---

## Form-First Input Principle

No authoring surface in this app requires the user to hand-type JSON by default — not the request body, not scenario step assertions, not any future feature that captures structured data. This applies everywhere, not just the Scenario Suite.

- **Default view is always a fixed-option UI**: key/value rows for objects (a `Form` mode, matching `BodyEditor.tsx`/`FormBodyEditor.tsx`/`StepBodyRows.tsx`), type/operator/value pickers for rule-like data (matching `StepAssertionsEditor.tsx` — `Select` for type and operator, plain `Input` for the value, never a free-text expression field).
- **Raw/JSON is always secondary, explicit, and opt-in** — a `Form | Raw` toggle strip (two `h-5`/`h-6` buttons, `role="tablist"`/`role="tab"`, left button rounded-l, right rounded-r, active state `bg-muted/60 text-foreground`) sits directly above the field, defaulting to `Form`. Label the toggle's tablist by what it controls (e.g. `aria-label="Body input mode"`, `"Assertions input mode"`) so multiple toggles in the same card/form are distinguishable by screen readers and by tests (`within(getByRole('tablist', {name: ...}))`).
- **Form is the source of truth while active**: row edits serialize into the underlying JSON text immediately (not only on toggle) — e.g. `StepBodyRows`'s `onChange` recomputes `bodyText` on every row change — so submit/dry-run/validation logic never needs to know which mode authored the value.
- **Switching Raw → Form re-parses best-effort**; switching Form → Raw serializes current rows. If the form already has rows, switching back to Form preserves them rather than re-parsing Raw edits (matches the main request builder's `setBodyMode` precedent) — this is a deliberate, accepted trade-off, not a bug.
- **Never introduce an expression/scripting field** (e.g. a free-text "assertion expression" input) as an alternative to Raw JSON — that would violate the Flat Assertion Constraints / no-scripting-engine guardrail in `docs/phase-6.md`. The only two authoring modes are fixed-option rows and structured JSON; there is no third, more powerful mode.
- This principle governs new UI, not a mandate to retrofit every existing raw-text field in one pass — apply it when building or materially reworking an authoring surface.

## Style Constraints

- Use **Tailwind classes exclusively.** No feature-level CSS files. No inline styles when Tailwind can express the rule.
- Use **shadcn/ui** for all primitive components (Button, Input, Select, Checkbox, Dialog, etc.)
- No competing UI libraries.
- Keep surfaces compact and readable in both dark and light themes.
