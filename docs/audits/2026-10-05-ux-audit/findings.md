# Open Findings — UX Audit 2026-10-05

Every open finding from this run, P0 → P3, in the `/ux-audit` §5 format. Fixed findings are in [`fixed.md`](fixed.md). Repro steps start logged in as an owner of a seeded project (`dana.owner@example.com`, see README "Seeded data"). Screenshots referenced as `screenshots/<name>.png` are committed; others are described inline.

---

## UX-endpoint-base-url-hidden — The host a request will hit is never visible at Send

⚑ **Needs your decision**

| Field | Content |
|---|---|
| **Severity** | P1 |
| **Persona** | Both (Power most exposed: several environments) |
| **Lens** | Feedback/state · Error prevention |
| **Evidence** | `frontend/src/features/request/components/URLBar.tsx:23-31` (design comment: the chip "shows the literal label 'Base URL' … never the resolved value"), `:206`. `frontend/src/features/projects/components/tabs/OverviewTab.tsx:119` tells users the base URL is "Displayed as a muted prefix in the URL bar", which is false. Environment trigger dot is the same green for every environment (`TopBar.tsx:224-227`). Screenshots `04-endpoint-open.png`, `10-run-light-sent.png`. |
| **Repro** | 1. Open any endpoint. 2. Switch environment Staging → Production. 3. Look at the URL bar: the chip still reads "Base URL" and the dot is still green; the host appears only on hover/focus. |
| **Why it matters** | The one fact that decides whether you're about to hit production is behind a hover. The chip's primary click also silently turns the base URL off for that request. |
| **Direction** | **A (recommended):** render the resolved host (muted, truncated with `title`) inside the chip; move the on/off toggle into the existing popover; mark environments named like `prod*` (or give each its own dot hue). **B:** keep the label, but show the host in the environment trigger (`Staging · api.staging…`) and correct the Overview copy. Either way, the Overview sentence must be corrected (S, can ship separately — see `UX-settings-base-url-copy`). |
| **Size** | M (URLBar chip + TopBar trigger + tests; reverses a recorded design decision) |
| **Fix-now?** | No — reverses a deliberate earlier UX decision (the URLBar comment), so it's a direction call for the user. |

## UX-global-browser-reserved-shortcuts — Advertised shortcuts the browser keeps for itself

⚑ **Needs your decision**

| Field | Content |
|---|---|
| **Severity** | P1 |
| **Persona** | Power |
| **Lens** | Efficiency · Consistency |
| **Evidence** | `ShortcutsDialog` lists Close tab `Ctrl+W`, Toggle theme `Ctrl+Shift+T`, New project `Ctrl+Shift+N` (screenshot `12-shortcuts.png`). Bound in `frontend/src/pages/WorkspacePage.tsx:627-640` (Ctrl+W), `:666`, `:673`; the comment at `:627-631` claims "preventDefault blocks browser tab close". Chromium and Firefox never deliver these chords to the page (Ctrl+N/T/W and their Shift variants are browser-reserved), so in the web build they close the browser tab, reopen a closed tab, or open an incognito window. The Electron build intercepts them in `main.js`, so they work there. Not reproducible under Playwright (reserved chords aren't simulated), so this is from source + browser behaviour. |
| **Repro** | 1. Open Postboy in Chrome (web build). 2. Press Ctrl+W expecting to close the endpoint tab → the whole browser tab closes (only the `beforeunload` guard catches unsaved edits). |
| **Why it matters** | The power user trusts the dialog; three of its 18 rows do something destructive or unrelated in the browser. |
| **Direction** | **A (recommended):** keep the chords for Electron, add web-safe alternates (e.g. `Alt+W`, `Alt+Shift+T`, `Alt+Shift+N`) and have `ShortcutsDialog` show the binding for the platform it runs on. **B:** mark the three rows "Desktop app only" on the web build. Group the dialog's 18 rows (Request · Navigation · Workspace) in the same pass. |
| **Size** | M (bindings in WorkspacePage + Electron parity + dialog) |
| **Fix-now?** | No — picking replacement bindings is a direction call; size M. |

## UX-scenario-pillar-buried — The concurrency pillar is buried and mislabelled

⚑ **Needs your decision**

| Field | Content |
|---|---|
| **Severity** | P1 |
| **Persona** | Beginner (discovery), QA role |
| **Lens** | Discoverability · Clarity |
| **Evidence** | Sidebar section is "Workflows" (`ScenarioSuitePanel.tsx:142`) while PRODUCT.md, the handbook and Contract tab copy say "Scenario Suite"; row metadata `1× · 0 steps` (`:278`) never says "thread"; the section sits below the entire endpoint tree (`WorkspacePage.tsx:777-783`) — with 56 endpoints expanded it scrolls off-screen. Nothing on the workspace empty state mentions concurrency (three cards: Method + Path, Contracts, Examples — `WorkspacePage.tsx:180-196`; the Examples card even calls examples "replayable scenarios"). |
| **Repro** | 1. Select a project with many endpoints and expand folders. 2. Look for the race-condition feature — the "Workflows" header is below the fold, and its rows read `1× · 0 steps`. |
| **Why it matters** | PRODUCT.md names concurrency QA as one of the product's two reasons to exist; a beginner never finds it, and the vocabulary doesn't match the docs. |
| **Direction** | **A (recommended):** pick one term (UI and PRODUCT.md agree), write `1 thread · 0 steps`, pin Resources/Workflows as collapsible fixed sections above the scrolling tree, and replace the Examples card with a Scenario Suite card on the empty state. **B:** keep the layout, only rename and fix the row metadata (S). |
| **Size** | L (IA change in the sidebar + vocabulary across UI/docs) |
| **Fix-now?** | No — IA/navigation restructure and a terminology decision. |

## UX-variables-server-active-env-ignored — The server's "active environment" is written but never read

⚑ **Needs your decision**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both (a teammate, or the same user in a new browser) |
| **Lens** | Feedback/state |
| **Evidence** | `TopBar.tsx:183-191` writes the project-wide `is_active` flag "so a teammate … sees the same active environment", but nothing reads `Environment.is_active` back (`grep is_active frontend/src` → only the type and that comment). Seeded `Staging` with `is_active=true`; a fresh login shows "No Environment" (screenshot `02-after-login.png`). Picking "No Environment" doesn't clear the server flag either. |
| **Repro** | 1. In browser A pick Staging. 2. Log in as the same user in browser B (or clear site data). 3. The selector shows "No Environment"; requests resolve without Staging's variables. |
| **Why it matters** | The comment and the backend column promise a shared active environment; users get a silent fallback to no environment. |
| **Direction** | **A (recommended):** when this browser has no stored pick for the project, adopt the server's `is_active` environment; have "No Environment" clear the flag. **B:** drop the "teammates see it" promise and treat the flag as dead (comment + docs). |
| **Size** | M (needs a per-project "user chose none" marker to avoid re-adopting) |
| **Fix-now?** | No — two plausible directions; adopting a teammate's pick changes behaviour users would notice. |

## UX-sidebar-delete-confirm-escape — Inline delete confirmations ignore Escape and say Yes/No

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Power, keyboard users |
| **Lens** | Accessibility · Consistency |
| **Evidence** | Project delete confirm (`ProjectNavItemDeleteConfirm.tsx`) stayed open after Escape in the live app (focus correctly lands on "No" when it opens — `ProjectNavItem.test.tsx:304`). Buttons read "Yes"/"No" rather than verbs, the copy doesn't state what goes with the project (UI-05), and the truncated project name has no `title` (UI-07). The workflow delete confirm (`ScenarioSuitePanel.tsx` `ScenarioSuiteDeleteConfirm`) is the same inline shape. |
| **Repro** | 1. Hover a project → Delete. 2. Press Escape → still open. |
| **Why it matters** | A destructive prompt that doesn't answer the universal "cancel" key, and doesn't state its blast radius. |
| **Direction** | Move both inline confirms to the shared `AlertDialog` (Delete / Cancel, full name, cascade: endpoints, folders, workflows, history) — the pattern the endpoint delete already uses. |
| **Size** | M (two components + tests) |
| **Fix-now?** | No — size M. |

## UX-response-nonjson-warning — Every non-JSON body is shown as a JSON parse failure

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Beginner |
| **Lens** | Feedback/state · Clarity |
| **Evidence** | `ResponseBodyView.tsx:144-150` and `ResponseDisplay.tsx:108`: yellow "Could not parse response as JSON" for any body that isn't JSON, regardless of `Content-Type`. Screenshot `05-after-send.png` (a `text/html` 405 page). |
| **Repro** | 1. Send a request whose response is HTML or plain text (e.g. POST `/api/health` → 405 HTML). 2. Body tab shows a yellow parse warning above raw markup. |
| **Why it matters** | HTML and text responses are legitimate; a warning makes the tool look broken at the first error a beginner hits. |
| **Direction** | When `Content-Type` isn't JSON, show a muted label ("HTML response · text/html", "Plain text response") instead of the warning; keep the yellow warning only when the server claims JSON and parsing fails. |
| **Size** | S |
| **Fix-now?** | Eligible — not taken this run (5-fix cap; ranked below the two P1s and three cheaper P2s). |

## UX-workflow-empty-run-copy — A 0-step workflow says "Click Run…" while Run is disabled

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Beginner |
| **Lens** | Clarity · Feedback/state |
| **Evidence** | `ScenarioRunView.tsx:186-189` shows "Click Run to fire this workflow's steps in order." whenever nothing blocks; Run is `disabled` when `suite.steps.length === 0` (`:126`). Screenshot `13-workflow.png`. UI-03. |
| **Repro** | 1. Create a workflow, don't add steps. 2. Open it: "Click Run…" above a disabled Run button. |
| **Why it matters** | The differentiating feature's first screen is a dead end with copy that contradicts the button. |
| **Direction** | 0 steps → "No steps yet. Add endpoints as steps in Edit." with an Edit action for editors and "No steps yet — a project editor adds them." for read-only members. |
| **Size** | S |
| **Fix-now?** | Eligible — not taken this run (5-fix cap). |

## UX-endpoint-auth-inherited-unresolved — "Inherited" auth is shown as protected without saying what it inherits

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both |
| **Lens** | Clarity · Recognition |
| **Evidence** | `EndpointSummaryCard.tsx:133,142,155`: `isProtected = authType !== 'none'`, so `inherit` renders yellow with a lock even when the project default is None. Resolution is project-default only (`lib/authInjector.ts:176`). Screenshot `04-endpoint-open.png` (project has no auth, label "Inherited" in yellow). |
| **Repro** | 1. Project with default auth None. 2. Open any endpoint with auth Inherit → "Inherited" in yellow with a lock. |
| **Why it matters** | The strip exists so nobody has to open the Auth tab to know what an endpoint needs; "Inherited" answers nothing and the colour claims auth is required. |
| **Direction** | Resolve against the project default: "Bearer Token · inherited" (yellow, lock) or "None · inherited" (muted, unlock). |
| **Size** | S |
| **Fix-now?** | Eligible — not taken this run (5-fix cap). |

## UX-tabs-unsaved-vs-4xx-dot — Unsaved and 4xx tab dots are the same colour

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both |
| **Lens** | Feedback/state · Accessibility (colour-only) |
| **Evidence** | `TabBar.tsx:81` unsaved `bg-amber-700 dark:bg-amber-400`; `:129` 4xx `bg-yellow-400`. Both are 6px dots; indistinguishable in Duelist (screenshot `05-after-send.png`: yellow dot next to "Saved"). A11Y-07 (meaning by colour alone). |
| **Repro** | 1. Send a request that returns 4xx. 2. Edit another endpoint without saving. 3. Compare the two tab dots. |
| **Why it matters** | "You have unsaved work" and "the last request failed" read the same. |
| **Direction** | **A (recommended):** unsaved becomes a hollow ring (shape, not hue), the execution dot stays filled. **B:** move unsaved to an italic tab title (VS Code style). |
| **Size** | S |
| **Fix-now?** | No — two plausible directions. |

## UX-settings-base-url-copy — Overview help text describes a URL-bar prefix that doesn't exist

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Beginner |
| **Lens** | Clarity |
| **Evidence** | `OverviewTab.tsx:119` "Displayed as a muted prefix in the URL bar" vs `URLBar.tsx:23-31` (chip shows the label only). |
| **Repro** | Project Settings → Overview → read the Base URL help, then look at the URL bar. |
| **Why it matters** | Docs-in-UI that contradict the screen erode trust in every other hint. |
| **Direction** | Rewrite to "Shown as the Base URL chip in the URL bar — hover it to see the value." (or whatever `UX-endpoint-base-url-hidden` decides). |
| **Size** | S |
| **Fix-now?** | Eligible copy fix, but it should follow the ⚑ decision on `UX-endpoint-base-url-hidden` so it isn't rewritten twice. |

## UX-response-duplicate-extract-cta — One action, three names, two buttons

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Beginner |
| **Lens** | Consistency · Minimalism |
| **Evidence** | After a 2xx with no Resource: header button "Extract as Resource" (`RequestPanel.tsx:640`) and banner "Save this response shape as your contract? Save as Resource" (`:654-675`) open the same dialog; the Contract tab calls it "Extract from last response" (`ContractView.tsx:110`). Screenshot `10-run-light-sent.png`. |
| **Repro** | Send a 2xx request on an endpoint with no Resource. |
| **Why it matters** | Two adjacent CTAs with different names suggest two different actions. |
| **Direction** | Keep the banner (it explains why), drop the header button while the banner is visible, and use one verb everywhere ("Save as Resource"). |
| **Size** | S |
| **Fix-now?** | No — choosing which CTA survives is a direction call (the header button was deliberately promoted by the 2026-08-21 audit). |

## UX-accent-tint-contrast — Accent text on the accent tint is 4.35:1 in Wanderer

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both |
| **Lens** | Accessibility · Look & feel |
| **Evidence** | `contrast-scan.js` (light): "Run"/"Contract" active view tab and "Extract as Resource" — `#c2410c` on `#f8e8e1`, 4.36:1 at 12px/500. Pattern: `bg-primary/10 text-primary` in `WorkspacePage.tsx:940,974`, `RequestPanel.tsx:609,634`, `ScenarioTabView.tsx:106,126`. DESIGN.md's Active tab-row recipe is exactly this pair. A11Y-02. Computed: `/8` tint → 4.48, `/6` → 4.62; `orange-800` text → 6.13. |
| **Repro** | Wanderer theme → any endpoint → the active "Run" tab label. |
| **Why it matters** | The most-seen accent state fails AA by a hair on the light theme. |
| **Direction** | **A (recommended):** a lighter tint in light mode only (`bg-primary/6 dark:bg-primary/10`) and update DESIGN.md's recipe. **B:** a darker text step (`text-orange-800 dark:text-primary`) — passes widely but leaves the token system. |
| **Size** | S (but changes a DESIGN.md recipe) |
| **Fix-now?** | No — changes a DESIGN.md component recipe (token/palette rule). |

## UX-workspace-empty-state-cards — The project empty state is generic and off-palette

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Beginner |
| **Lens** | Look & feel · Clarity |
| **Evidence** | Three feature cards with blue/green/purple icons (`WorkspacePage.tsx:180-196`); green collides with the POST method colour; the Rarity Rule reserves accent hue for one thing. Screenshot `03-project-selected.png`. |
| **Repro** | Select a project with no endpoint open. |
| **Direction** | Fold into `UX-scenario-pillar-buried` (replace the Examples card with Scenario Suites) and render the icons in `text-muted-foreground`. |
| **Size** | S |
| **Fix-now?** | No — depends on the ⚑ vocabulary decision above. |

## UX-request-default-subtab — The request sub-tab opens on Headers, even for a POST with a body

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Power |
| **Lens** | Efficiency |
| **Evidence** | `RequestPanel.tsx:105`; screenshots `04-endpoint-open.png` (POST → Headers active). |
| **Direction** | Default to Body for methods with a body and Params otherwise; remember the user's last pick per tab. |
| **Size** | S |
| **Fix-now?** | No — two plausible defaults. |

## UX-sidebar-lattice-texture — Decorative lattice texture behind sidebar and JSON

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Both |
| **Lens** | Look & feel · Accessibility |
| **Evidence** | `AmbientTexture` in `FolderTreePanel.tsx:682` and `ResponseBodyView.tsx:128`; detector `repeating-stripes-gradient`. DESIGN.md: identity is "never on decorating the JSON a user is trying to read". JSON string green measures 4.47:1 on the textured response background (light). |
| **Direction** | Remove the texture from the response tree (keep it on chrome if wanted). |
| **Size** | S |
| **Fix-now?** | No — the texture is a deliberate identity element; removing it is the user's call. |

## UX-settings-members-prose — Members explanation set in 10px uppercase

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Beginner · Sam |
| **Lens** | Accessibility · Clarity |
| **Evidence** | `MembersTab.tsx:400` — two sentences in the section-label style (`text-[10px] uppercase`); screenshot `15-settings-Members.png`. Role meanings (Frontend vs QA) aren't explained anywhere on the tab. Avatar initials 3.75:1 (light). |
| **Direction** | Sentence-case `text-xs text-muted-foreground` prose plus one line per role; `-700`/`-800` initials on the light avatar tint. |
| **Size** | S |
| **Fix-now?** | Eligible — not taken (cap). |

## UX-readonly-contract-ctas — Read-only members are offered contract actions they can't take

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Beginner (QA role) |
| **Lens** | Clarity |
| **Evidence** | Summary strip "None defined — define in Contract →" (`EndpointSummaryCard.tsx:58-65`) and Contract intro "generate the contract instead of typing it by hand" (`ContractView.tsx:68`) shown to a `qa` member (screenshots `16-qa-endpoint.png`, `17-qa-contract.png`). The view-only banner itself is good. |
| **Direction** | For `!canEditProject`, render "None defined" without the link and drop the generate sentence. |
| **Size** | S |
| **Fix-now?** | Eligible — not taken (cap). |

## UX-integrations-placeholder — Integration key placeholder reads as a typed value

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Beginner |
| **Lens** | Clarity |
| **Evidence** | `IntegrationsTab.tsx:449` placeholder `pms` in mono at near-value weight (screenshot `15-settings-Integrations.png`); help repeats "e.g. pms". |
| **Direction** | Placeholder `e.g. billing-service`, keep the help line. |
| **Size** | S |
| **Fix-now?** | Eligible — not taken (cap). |

## UX-perf-no-route-splitting — Every route loads eagerly

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Both |
| **Lens** | Performance |
| **Evidence** | `App.tsx:20-36` imports admin pages and login backdrops eagerly; impeccable audit measured one ~1.2 MB entry bundle. |
| **Direction** | `React.lazy` the Admin and Profile routes. |
| **Size** | S |
| **Fix-now?** | No — performance, outside the UX easy-win scope this run. |
