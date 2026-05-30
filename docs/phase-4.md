# Phase 4 — UX/UI Hardening & Developer Experience

## Milestone Goal

Transform the functional workspace into an identity-clear, ergonomically polished tool that immediately communicates **"Contract-First API Workspace"** — not a generic API client. Every screen should surface the contract layer (DTOs, Resources, Inheritance, Drift) as first-class citizens, not afterthoughts buried in secondary tabs.

---

## 🛑 Critical Phase Gate Rule

Phase 3 must be fully completed before Phase 4 development begins.

---

## Design Principles (established this phase)

- **Run = Discovery.** The Run view permanently shows the endpoint's full contract (DTO, Resource, Auth, Health) via the EndpointSummaryCard. No navigation required to understand what an endpoint expects and returns.
- **Contract = Editing.** The Contract tab is for modifying schemas — not for discovering them.
- **Explicitness over hiding.** Drift violations, required fields, auth status — all visible at a glance without drilling into sub-panels.
- **Icons, not symbols.** All action buttons use `lucide-react` icons. No UTF-8 character hacks (`✎`, `✕`, `▾`).

---

## 🎯 Phase 4 Deliverables

### ✅ Contract Identity Layer (Completed)

- [x] **Icon system** — All UTF-8 symbols replaced with `lucide-react` icons throughout sidebar, fields, folders, resources, variables, and response panels
- [x] **TopBar tagline** — "Contract-First" subtitle visible alongside "API WORKSPACE" branding
- [x] **View mode tabs with icons** — `Run (▶) | Contract (</>) | Examples (📖) | History (🕐)` — "Schema" renamed to "Contract"
- [x] **EndpointSummaryCard** — Persistent strip in Run view showing all three contract pillars:
  - Request Schema (DTO name + field count, or "None defined" → link to Contract tab)
  - Response Resource (resource name + inheritance chain + field count, or "None linked")
  - Authentication (Bearer Token / None / Public)
  - Contract Health status (✓ Valid / ⚠ N Drift Violations / — Not yet run)
- [x] **Response Validation sub-tab** — Body | Headers (N) | Validation — DriftReport moved from inline-in-Body to dedicated Validation tab; Validation tab only appears when a resource is linked
- [x] **Tab bar execution status dot** — 6px colored dot per open tab (green 2xx / yellow 4xx / red 5xx / pulsing loading)
- [x] **Empty state feature cards** — "Contract-First API Workspace" with three feature cards (Request Schemas / Drift Detection / Examples) when no project selected
- [x] **History tab** — Standalone request journal extracted from Run view into its own tab
- [x] **Contract inheritance tree** — `ResourceContractTree` in Contract view shows full ancestor chain with own fields per resource level, making inheritance visually explicit

### UI Polish & Theme

- [ ] **Dark/light mode toggle** — User-accessible theme switcher in TopBar. Must use Tailwind's `dark:` variant system with a class applied to `<html>`. Persist preference to localStorage. Both themes must meet the density and contrast requirements from `docs/rules/postman-ui.md`.

- [ ] **Sidebar focus follows tab** — When an endpoint tab is activated (by clicking a tab or opening an endpoint), its parent folder(s) in the sidebar auto-expand to reveal it. If the endpoint is inside a subfolder, both the root folder and subfolder expand. The active endpoint row scrolls into view. Collapsing remains user-controlled.

### Body Input Modes

- [ ] **Form-based body input** — Toggle between **Form** mode (key-value rows) and **Raw** (JSON editor) in the Body tab of the request panel.
  - Form mode renders one row per DTO field (if a DTO exists) with type-appropriate inputs
  - Additional rows can be added manually beyond the DTO definition
  - On toggle to Raw, form state serializes to JSON; on toggle to Form, JSON deserializes to rows
  - Works correctly with `PUT` requests — does **not** use `_method` override or body spoofing; sends the body as-is with the correct HTTP verb
  - If no DTO is defined, Form mode shows an empty add-row interface identical to Postman's params table

### Examples

- [ ] **Fix example playback** — Loading an example into the request draft must correctly populate: URL, method, headers, and body (both Form and Raw modes). Currently broken. Root cause: investigate whether `initDraft` overwrites the loaded example state or whether the `onExampleLoaded` callback fires before state settles.
- [ ] **Example response preview** — When viewing the Examples list, clicking an example shows its saved response body and status inline (without sending a request) — a read-only response preview panel inside ExampleManager.

### DTO Validation on Body

- [ ] **Required field indicators in Form mode** — When a DTO exists for the endpoint, form rows that map to required DTO fields display a `req` badge. Non-required fields display nothing. This is informational only.
- [ ] **Missing required field warning in Raw mode** — When the body JSON editor contains a payload that is missing one or more DTO-required fields, show a soft warning banner above the body: "⚠ N required fields missing: `field_a`, `field_b`". Non-blocking — QA testers frequently test what happens when required fields are absent. The warning must never prevent sending.
- [ ] **DTO field type hints** — In Form mode, the type of each field (string / integer / boolean / enum) is shown as a label next to the input to guide value entry.

---

## 🚧 Scope Boundaries

**In Scope:**
- Frontend-only UI/UX changes
- Zustand store additions for theme and body form state
- TanStack Query hooks already in place (no new backend endpoints needed for this phase)
- Fixing broken example playback (frontend state management bug)

**Out of Scope (Phase 5+):**
- Concurrency testing, scenario suites, batch dispatchers
- Any new Laravel backend endpoints or schema changes
- Desktop/Electron packaging
- Authentication preset management beyond bearer token (Phase 5+ feature)

---

## 🎯 Phase 4 Definition of Done

Do not close Phase 4 until all items are checked:

- `[x]` Contract Identity Layer — all items completed and visually verified via Playwright
- `[ ]` Dark/light mode toggle persists across page reloads
- `[ ]` Sidebar auto-expands to active endpoint on tab switch
- `[ ]` Form body mode renders DTO fields and serializes correctly to JSON
- `[ ]` PUT requests work correctly in Form mode (no method override)
- `[ ]` Example playback populates all draft fields correctly
- `[ ]` Example response preview visible inline in ExampleManager
- `[ ]` Required field warning shown in Raw JSON body mode (non-blocking)
- `[ ]` DTO field type hints visible in Form mode
- `[ ]` All checks pass: `pint --test`, `npm run lint`, `tsc --noEmit` (both frontend and e2e)
- `[ ]` Backend test suite: 321+ tests passing (no regressions)
