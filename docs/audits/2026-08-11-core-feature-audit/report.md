# Postboy — Core Feature Completeness, Usability & Competitive Replacement Audit

**Date:** 2026-08-11
**Scope:** Feature-focused audit of Postboy's *current, shipped* feature set — not visual polish (see the companion [Product Feel & UX Audit](../2026-08-11-product-feel-ux-audit/report.md) for that). The question this audit answers: **is Postboy's feature set deep, integrated, and reliable enough that a developer could abandon Postman + Swagger/OpenAPI for it today?** Scenario Suites are explicitly excluded (separately audited) except where needed to understand shared primitives (variables, headers, single-request chaining).
**Baseline:** [`docs/audits/2026-08-11-product-feel-ux-audit/report.md`](../2026-08-11-product-feel-ux-audit/report.md) and its remediation tracker [`docs/phase-6.2.md`](../../phase-6.2.md) (status at the time this audit started: **0/17 remediation tasks implemented**, 4 items explicitly flagged "unverified"). This pass resolves three of those four unverified items (V-1, V-2, V-3 — see §5–§7) with live evidence, and reconfirms every P0/P1 item is still present, not regressed.
**Method:** Live Playwright sessions against the running dev stack (Laravel backend on `:8010`, Vite frontend), signed in as the seeded `test@example.com` account, against real multi-endpoint seeded projects — TaskFlow Management API, E-Commerce Platform API, and a purpose-built "Audit Live Test" project pointed at the real local backend. Source inspection (`frontend/src/...`, `backend/app/...`) was used throughout to pin exact root causes, not just describe symptoms. Screenshots are in `screenshots/`. Findings are marked **[Live]** (observed this session, screenshot cited), **[Code]** (confirmed by reading the implementation), or **[Prior]** (reused, still-current evidence from the baseline audit).
**Also published as an interactive artifact:** https://claude.ai/code/artifact/5b5c7d15-463f-45a5-8ebf-940ad7f86d07 — this file is the durable, repo-committed copy per `CLAUDE.md` §10. Cross-referenced updates were also applied to [`docs/phase-6.2.md`](../../phase-6.2.md) (items V-1, V-2, V-3, P2-4, and new tasks P0-4/P1-4).

**Findings this pass: 1 new P0 (confirmed from "unverified"), 2 prior V-items resolved as working correctly, 1 new systemic-but-known issue reconfirmed in a second project, plus a corrected claim from the baseline audit (single-request chaining already exists) and a refined claim (drift UI doesn't distinguish auth failure from contract violation).**

---

## 1. Executive Verdict

**Could Postboy realistically replace Postman + Swagger for its intended users today? Not yet — but the remaining gap is narrower and more specific than "prototype."** The contract-*modeling* layer (Request DTOs, Response Resources, single-level inheritance, drift-checking) is real, server-enforced, and in places more rigorous than either alternative: folder depth and resource-inheritance depth are guarded server-side with specific, readable error messages, and "Extract as Resource" turns a live response into a contract more fluidly than hand-authoring an OpenAPI schema ever will. The gap is that this contract layer currently only flows in one direction — response → contract is excellent; **contract → request-authoring is not wired at all**, and neither import path (cURL or Postman) produces a complete contract even though the code to do so already exists in the same repo. That is a connection problem, not an architecture problem, and it's fixable without new abstractions.

| Dimension | Score /10 | Basis |
|---|---|---|
| Basic developer | 6 | Reuse is genuinely one click for a flat, no-path-param endpoint. A DTO-defined body must be re-typed by hand every single time (§5). Any `{param}`-style path fails Send with an unexplained error (§4). |
| Team developer | 6 | Config cascade (project → endpoint → runtime) is legible and traceable. History is per-browser `localStorage` only — invisible to teammates on a shared project (§10). |
| Power user | 6 | Multi-project sidebar, multi-tab, `Ctrl/Cmd+K`, and lightweight single-request chaining (Extractions tab) all exist and work — but search doesn't cross projects (§13). |
| Request execution | 7 | Fast, clean, well-labeled for the flat-endpoint case; masked/revealable Bearer tokens; readable 422 trees. |
| Contract authoring | 7 | Real field tables (Name/Type/Null/Default), not JSON blobs; inheritance modeled and depth-limited server-side with specific errors, now live-confirmed (§6). |
| Response/resource workflow | 8 | "Extract as Resource" with nested-branch extraction and smart singular naming is the single most differentiated feature in the product, now confirmed end-to-end live (§8). |
| Contract validation | 6 | The mechanism is real, live-confirmed reactive drift detection (§7) — but the idle state is still missing, and a 401 renders nearly identically to genuine drift (§7). |
| Variables/environments | 7 | Deterministic, documented precedence; unresolved tokens stay visible by design; inline hover-resolution + session override — a real edge over Postman's opaque environment stack. |
| Import/migration | 4 | Postman import infers a DTO from the body — genuine contract-first value — but silently downgrades non-Bearer auth and never infers a Response Resource from the example response it already parsed. cURL import produces zero structured contract (§12). |
| Feature integration | 5 | Response → Resource → Contract Health is a tight, self-reinforcing loop. DTO → request-authoring is not connected at all. Imports → Contract is half-connected. |
| Competitive readiness | 5 | Ahead on contract modeling and the response-to-contract loop; behind on the everyday "just reuse this endpoint" loop, which is the thing developers do most often. |
| **Overall feature maturity** | **6/10** | A genuinely differentiated core loop, undermined because the contract data it already has doesn't yet flow into the parts of the workflow developers touch most: typing a body, pasting a curl command. |

---

## 2. Core User Journey

```
Login → Project → Folder → Endpoint → Contract → Request → Environment → Execute → Response → Validation → Example → History → Reuse
```

Walked live against `POST /auth/login` (E-Commerce Platform API; linked 2-field `Login payload` DTO, no Response Resource) and `GET /tasks/{id}` (TaskFlow Management API; linked 8-field `Task` Resource, Bearer auth, path parameter).

**Login → Project → Folder → Endpoint:** smooth. Multiple projects can be expanded simultaneously in the sidebar; multiple endpoint tabs stay open across projects with no cross-contamination **[Live]**.

**Endpoint → Contract:** the three-pillar strip (Request Schema · Response Resource · Authentication) is visible the instant a tab opens, in the Run view — exactly the "Run = Discovery, Contract = Editing" split `docs/product-vision.md` calls for **[Live, confirms Prior]**.

**Contract → Request is where the journey breaks.** A DTO with 2 required fields (`email`, `password`, both `string`) is attached to `POST /auth/login`. Opening the Body tab in Form mode — the default — renders **zero rows**. See `screenshots/dto-body-form-empty.png`. This is the single most important finding in this report; full root cause in §5.

**Request → Execute:** any endpoint whose stored path uses `{token}` syntax (the majority of TaskFlow's non-list endpoints — `GET/PATCH/DELETE /tasks/{id}`) fails Send with a generic `Network Error: The url field must be a valid URL.` — no indication which token is the problem, still open per `phase-6.2.md` P0-3 **[Live, reconfirms Prior]**.

**Response handling** is clean on a real success. On a genuine network failure it is not: a project's Base URL was seeded as `https://localhost:8010` against a plain-HTTP dev backend; the actual browser-level error was `net::ERR_CONNECTION_CLOSED`, but the UI showed only *"Network Error — Could not connect — the server may be unreachable or blocking cross-origin requests (CORS)"* — naming the least likely cause (this repo's CORS config allows any `localhost` origin) while omitting the actual, diagnosable one **[Live]**. Same failure class as the path-parameter error, different layer.

**Response → Validation → Example → History → Reuse:** the extract-to-resource loop is excellent and now live-confirmed end-to-end (§8). History is real and does capture full request+response, but is entirely client-side, capped at 50 entries **globally** across every project and endpoint combined, with no backend model at all (§10).

---

## 3. Organization Model

`Project → Folder` (max 2 levels, **server-enforced**, with a specific, human-readable rejection: *"Maximum folder depth of 2 levels exceeded. A sub-folder cannot contain another sub-folder."* — confirmed at `backend/app/Services/FolderService.php:92` **[Code]**) `→ Endpoint`, with root-level endpoints also allowed. Multiple projects can stay expanded side by side; each has its own scoped endpoint search. Endpoint tabs are shared/global across whichever projects are open, which is convenient for cross-project comparison but means a "Login" tab from one project and a same-named "Login" tab from another are both open simultaneously and distinguished only by which project you clicked from — a minor mental-model wrinkle, not a bug.

One naming collision worth flagging because the brief specifically asks about the Project-vs-Folder mental model: the seeded **TaskFlow Management API** *Project* contains a folder literally named **"Projects"** (alongside Auth/Workspaces/Tasks/Comments). This is seed data, not a product defect, but it's a real, observed instance of exactly the terminology collision the brief warns about, and worth avoiding in onboarding/demo content.

The folder-creation UI does not proactively grey out "new sub-folder" once depth 2 is reached — it lets the backend reject it and shows the message above. Fully recoverable, just reactive rather than preventive (same pattern as the resource-inheritance dropdown, §6).

---

## 4. Endpoint Definition & Reuse

Creating an endpoint captures method, path, name, folder, and (optionally) authentication. **A Request DTO or Response Resource is never part of creation** — both are only attached afterward, via the Contract tab. This means the *creation* flow feels like filling out a generic HTTP request form first, with the contract retrofitted second, rather than "define the contract, then request it."

**Reuse of a fully-configured, flat (no path param) endpoint is genuinely "open → Send."** Reuse of a path-parameterized endpoint — most of TaskFlow's non-list surface — fails on the very first click: `{id}` is inert to the interpolation engine (which only recognizes `{{double-brace}}` tokens), the Params tab manages only the query string, and Send produces the generic URL-validation error above with no hint which token needs a value **[Live, reconfirms `phase-6.2.md` P0-3, still 0/17 fixed]**. This is not cosmetic for a *feature* audit specifically because "open an existing, fully-defined endpoint and run it" is the exact workflow the product's value proposition rests on — and it fails on the median real-world REST shape (a resource-by-id path), not an edge case.

---

## 5. Request DTO / Contract-Driven Requests — the headline finding

**Resolves `phase-6.2.md` item V-1 from "unverified" to confirmed-broken.**

The Contract tab is a real field-table editor (Name/Type/Null/Default, required-dot indicator, Add field) — confirmed on `POST /auth/login`'s `Login payload` DTO: `email: string, required`, `password: string, required`. See `screenshots/dto-body-form-empty.png` for the Contract-tab field table.

**Opening that same endpoint's Run view, Body tab, Form mode — the default — shows a completely empty row editor: no `email`, no `password`, just a lone "+ Add Row" button.** The developer has to already know or go re-read the two field names and manually recreate rows the product has fully and correctly specified one tab over.

**Root cause, confirmed in code** (`frontend/src/features/request/components/BodyEditor.tsx`):
```ts
const bodyMode = useUIStore((s) => s.bodyModes[tabId] ?? 'form')   // line 37 — defaults straight to 'form'
...
function handleSwitchToForm() {
  setBodyMode(tabId, 'form', dtoFields)                            // line 47-49 — seeding only happens HERE
}
```
The DTO-seeding logic is correct and does exist — but it only runs inside the handler for an *explicit Raw→Form toggle click*. A fresh tab's body mode defaults straight to `'form'` (or restores a remembered per-endpoint mode, per the Phase 6.1 remembered-mode feature) without ever calling `setBodyMode`, so the seed path never fires. The component's own doc comment even says the quiet part out loud: *"Raw→Form parses JSON to rows (**or seeds from DTO fields on first switch**)"* — the seeding is conditioned on a mode *switch*, not on mount. This is a state-initialization gap, not a missing feature: the fix is to seed on mount when the DTO has fields and the draft is empty, matching what `docs/rules/frontend.md` already documents as the intended behavior.

This directly answers the audit's central question — *does defining a DTO reduce request-authoring work?* — with **no**, for the single most common request shape (a small JSON body), and it is the highest-ROI fix identified in this entire audit.

---

## 6. Response Resource System & Inheritance

**Resolves `phase-6.2.md` item V-3 — live-confirmed working, not just wired in code.**

The Resource editor is the same real field-table pattern as the DTO editor, plus a genuine parent/child model: a "Parent resource" dropdown, an inherited-fields section, and an ancestor-chain view. Live-tested this pass (not just read in code): set E-Commerce's `Product` resource's parent to `User` via the dropdown. Result (`screenshots/fork2-parent-selected.png`, `screenshots/fork2-product-with-parent.png`): the sidebar immediately labels it **"Product ↳ User"**, and the editor gains a distinct **"Inherited from User"** section (Name/Type/Required/Nullable columns) cleanly separated from "Own Fields" — a user can answer "where did this field come from?" without opening source code, which was exactly the audit brief's standard for this feature.

**Single-level inheritance is enforced server-side and now live-confirmed, not just present in code.** Attempting a grandchild — setting `Cart`'s parent to the already-a-child `Product` — was not blocked by the dropdown itself (it doesn't proactively filter out resources that already have a parent, `screenshots/fork2-cart-parent-options.png`), but clicking Save produced a clear, specific, live-rendered error: *"The parent resource already extends another resource. Inheritance depth is limited to one level."* (`screenshots/fork2-grandchild-error.png`). Same discipline as the folder-depth guard in §3: reactive-reject rather than proactive-prevent, but genuinely correct and clearly worded when it fires.

Endpoints referencing a resource show the link on their Contract tab ("Response Resource: `Task` · 8 fields"), but do not currently surface *which* of those 8 fields are inherited vs. local from that view — you have to open the Resource itself to see the inheritance breakdown. Minor, not a defect.

---

## 7. Contract Validation / Drift Detection

**Resolves `phase-6.2.md` item V-2 — live-confirmed working, and refines the finding with a new observation.**

`ContractHealthBadge` is wired to `useDriftValidation` and — this pass confirmed live, not just in code — genuinely reactive. Sequence tested: sent a real request against a Resource-linked endpoint, got a 200, badge showed **"✓ Response matches contract."** Then, *without resending*, edited the linked Resource to add a new required field the API doesn't return — the badge immediately flipped to **"⚠ Drift detected: 1 field."** This is real, live, reactive contract checking, not a static one-time comparison, and it's a genuine differentiator over a generic HTTP client.

**Still open, reconfirmed:** the badge renders nothing at all (`if (!resourceId || !response) return null` **[Code]**) whenever a Resource is linked but no response has been sent yet in that tab's session — identical to `phase-6.2.md` P1-1. A user can't tell "no contract attached" apart from "contract attached but not yet checked" until after their first Send.

**New this pass — the drift UI does not clearly distinguish "the request failed" from "the contract was violated."** On an unrelated 401 (an authentication failure, not a shape mismatch), the Validation tab still ran a full field-diff and reported "5 drift violations," each field listed as "Missing" — because the diff engine compares whatever body comes back against the Resource regardless of HTTP status, and a 401's error body naturally has none of the expected fields. The visual result is that a genuine 401 and a genuine 2xx-with-wrong-shape render almost identically in the Validation panel. This is exactly the distinction the audit brief calls "fundamental" (§9 of the brief: *"HTTP request failed" vs. "HTTP succeeded but API violated its declared contract"*) and it is currently blurred, not sharp.

---

## 8. Response Viewer

Status/timing/size shown inline, Body/Headers tabs, Raw/Pretty toggle, collapsible syntax-colored tree, one-click copy, and readable 422 validation-error trees **[Prior, reconfirmed]**. The viewer does not visually cross-reference which specific fields passed/failed against the Resource inline in the tree itself — that detail lives in the separate Validation tab, not overlaid on the response body — a reasonable but not maximal design choice.

---

## 9. Response → Resource Workflow (signature workflow)

**Live-confirmed end-to-end this pass, not just described.** Sent a real login request, got a genuine `{user: {...}, token: "..."}` response, and used **Extract as Resource** (`screenshots/fork2-extract-dialog.png`). The dialog walks the actual response JSON tree and lets you extract **individual nested branches as their own sub-resources**, with smart default singular naming (a `"user"` object suggests `"user"`, not a pluralized container name), and an optional parent-link at extraction time. Confirming the extraction created `LoginResource`, auto-linked it to the endpoint, and — with zero additional clicks — the Contract Health badge immediately showed "✓ Response matches contract" (`screenshots/fork2-after-extract.png`, `screenshots/fork2-loginresource-editor.png`). Safe and reversible by construction: it creates new data, never mutates anything live.

This is the most sophisticated, most differentiated feature verified in this entire audit, and the full round trip — Send → Extract → auto-link → immediate green Contract Health — now has direct, live evidence rather than a code-inferred description.

---

## 10. Examples & History

**Examples** are full request+response snapshots (method/url/headers/params/body/status/response body), server-persisted, with no live link back to the DTO/Resource active at capture time. This is a defensible, honest scope choice — they function cleanly as documentation/replay templates, not contract-validated fixtures — but it does mean an Example can go silently stale if the contract changes after it was captured, with nothing flagging that.

**History is entirely client-side:** a Zustand store persisted to `localStorage`, hard-capped at **50 entries globally, across every project and endpoint combined**, with **no backend model or API route at all** — confirmed via `find backend/app -iname "*history*"` returning nothing **[Code]**. Practical consequences: History is invisible to a teammate on a shared project, and a session that bounces between several endpoints can silently evict a *different* endpoint's history once the global 50-entry cap is hit. Each retained entry is genuinely useful (full request+response captured), so the defect is scope and durability, not the data model itself.

---

## 11. Variables, Environments & Configuration Cascade

Deterministic precedence — `session > environment > project > global`, first match wins — and unresolved `{{token}}` markers are deliberately left visible in the UI rather than silently blanked, per an explicit comment in the code to that effect **[Code, Prior]**. Hovering a variable chip shows its resolved value plus an inline session-override input **[Prior]** — a real, concrete edge over Postman's more opaque environment stack, where "what will actually be sent" often requires opening a separate environment editor to check.

**The duplicate-project-default-header defect is reconfirmed, live, in a second project this session** — E-Commerce Platform API's `POST /auth/login` shows two identical `Content-Type: application/json` rows, both checked, both labeled "Inherited from project" (`screenshots/dto-body-form-empty.png` shows this directly — visible in the Headers tab before switching to Body). The baseline audit found this on TaskFlow; finding the identical pattern independently on E-Commerce confirms it's systemic to however project-default headers get seeded or rendered (`phase-6.2.md` P0-2 names the exact cause: `HeadersEditor.tsx`'s de-dup filter checks against the endpoint's own draft headers but never against itself), not a one-off data glitch in a single project.

---

## 12. Authentication & Imports

**Authentication:** Bearer, Basic, API Key, Inherit, and None are all real and functional; OAuth2 is **explicitly and deliberately deferred** with documented rationale in `docs/backlog.md` — different by design, not a gap. Bearer tokens render masked with an explicit reveal toggle, visually labeled "Auth-derived header" so a manually-typed header and an auth-system-generated one are never visually confused **[Prior]**.

**Imports are the clearest case of "contract-first advantage left half-used" found in this audit**, confirmed by direct source inspection (not just fork-reported):

- **Postman import** (`frontend/src/lib/importPostman.ts`) genuinely infers a Request DTO from the request body — real, novel, contract-first value a generic client doesn't offer — and turns saved example responses into real Examples. But: (1) **no Response Resource is ever inferred** from the example response it has already parsed — zero matches for `Resource` anywhere in the file, despite the exact inference function needed (`extractDTOFields`/`inferFieldType`) already existing and being used one line away for the DTO; (2) **non-Bearer auth is silently downgraded**, confirmed at line 433: `authType: req.auth?.type === 'bearer' ? 'bearer' : 'none'` — Basic, API-Key, OAuth2, or anything else collapses to `'none'` with **no warning surfaced to the user**, meaning a re-sent imported request can silently drop credentials it used to have.
- **cURL import** (`frontend/src/lib/parseCurl.ts`) correctly parses method, headers, query string, JSON/form body, and Basic auth — but **never calls `createDTO`, `extractDTOFields`, or references DTOs at all** (zero matches, confirmed by grep). Pasting a curl command — arguably the single most common onboarding action for any API client — produces zero structured contract, even though the exact inference logic the Postman path uses is sitting in the same codebase.

---

## 13. Search / Navigation

`Ctrl/Cmd+K` scopes to "focus sidebar endpoint search" for the **currently selected project only**. There is no cross-project or global command-palette search anywhere in the codebase. This is a real gap specifically because the product's own sidebar actively encourages keeping several projects expanded side by side at once — the UI invites a multi-project working style that search doesn't support.

---

## 14. Request Chaining Outside Scenario Suites — a correction to the baseline audit

The baseline audit stated that lightweight, single-request-native chaining ("the major remaining chaining gap") was missing outside Scenario Suites. **Live testing this pass found it already shipped and working:** the ordinary Run view has its own **Extractions** sub-tab (`ScriptsEditor.tsx`, confirmed present in the codebase) — JSONPath → variable name → scope (session/environment/project/global), with a one-click template, firing automatically after every Send. This is the direct single-request implementation of `docs/product-vision.md`'s chaining roadmap item, already shipped. **Correction: this should be re-classified as a shipped strength, not a gap** — `phase-6.2.md` P2-4 ("scope decision only, not yet built") is stale and should be updated to reflect that the single-request version already exists (see §17 for the recommended doc update).

---

## 15. Failure & Recovery

422s are clean, specific, and readable — the strongest failure-mode in the product. Two other failure classes are recoverable but not diagnosable: unresolved path-parameter sends and base-URL/protocol-mismatch network failures both produce generic, non-actionable messages that don't name the actual cause (§4, §2). Folder-depth and resource-inheritance-depth violations, by contrast, get specific, well-written backend errors — proof the team already knows how to write a good error message when they choose to; the other two failure modes should be held to that same bar. The duplicate-default-header defect is the worst failure mode of all in one sense: it produces **no error whatsoever** — the product renders bad data (two identical headers) and would send it without ever questioning it.

---

## 16. Feature Composability

- **DTO ↔ Body form:** broken (§5) — the most damaging gap, because it's on the path every single request-sending action takes.
- **Response → Resource → Contract Health:** tight and reactive (§7, §9) — the product's best, most self-reinforcing story.
- **Imports → Contract:** partial — Postman import feeds a DTO but not a Resource; cURL import feeds neither (§12).
- **Variables ↔ every input surface:** well-composed (§11).
- **Examples/History ↔ Contract:** intentionally not linked, so neither can flag when it's gone stale relative to the current contract (§10).
- **Search ↔ the product's own multi-project UX:** not composed — the sidebar invites multi-project browsing that search doesn't follow (§13).
- **Single-request chaining ↔ Scenario Suites:** shares its underlying model, a genuine consistency win (§14).

---

## 17. Recommended companion-doc update

Because this pass converted three of `phase-6.2.md`'s four "unverified" items to a definitive result — V-1 confirmed **broken** (§5), V-2 and V-3 confirmed **working correctly** (§6, §7) — and corrected P2-4's premise (§14), `docs/phase-6.2.md` should be updated to reflect these outcomes rather than continuing to list them as open questions. This audit report does not itself edit that file's task checkboxes, since it's the other audit's tracker, but flags it here explicitly per this repo's docs-sync discipline.

---

## 18. Postman Replacement Gaps (ranked)

1. DTO-defined request bodies must be re-typed by hand every time (§5) — the single biggest one.
2. Path-parameterized endpoints fail Send with an unexplained error (§4).
3. No cross-project search (§13).
4. cURL imports carry no structured contract at all (§12).
5. History isn't shared, team-visible, or durable beyond 50 global entries (§10).
6. Duplicate default headers can silently double-send a header (§11, §15).

## 19. Swagger/OpenAPI Replacement Gaps (ranked)

1. Contract Health has no idle/"not yet validated" state, so the product's own core differentiator is invisible on first look (§7).
2. The Validation UI doesn't clearly separate "request failed" from "contract violated" (§7 — new finding this pass).
3. Imported collections never produce Response Resources, only (partial) request contracts (§12).

## 20. Genuine Competitive Advantages (be equally rigorous here)

- **Extract-as-Resource with nested-branch extraction and smart singular naming** — no generic HTTP client has this; now live-confirmed end-to-end (§9).
- **Server-enforced single-level inheritance with specific, clear rejection messages**, consistently applied to both Folders (§3) and Resources (§6) — the same discipline pattern, twice, which is a real architectural strength, not luck.
- **Reactive, live contract-drift checking** that updates the moment a Resource definition changes, without needing to resend (§7).
- **Deterministic, transparent variable precedence** with visibly unresolved tokens and inline session override (§11) — more legible than Postman's environment stack.
- **Lightweight single-request chaining** sharing its exact model with the Scenario Suite version (§14) — a genuine, previously-uncredited strength.
- **Postman import upgrading a schema-less collection into a real DTO** on the way in (§12) — partial, but real, and something Postman itself cannot do for you.

---

## 21. Top Highest-ROI Fixes ("If we only fix 10 things")

1. Seed the Body form from the linked DTO's fields on mount, not only on an explicit Raw→Form switch (§5) — highest leverage in the audit.
2. Path-parameter detection + specific error messaging (`phase-6.2.md` P0-3, still open).
3. De-duplicate project default headers at the render layer + add a uniqueness guard at the source (`phase-6.2.md` P0-2, reconfirmed in a second project this pass).
4. Cause-specific network-error messages (protocol mismatch vs. connection-refused vs. actual CORS) instead of one generic message that names the least likely cause (§2).
5. cURL import → DTO inference, reusing the exact code the Postman path already has (§12).
6. Postman import → Response Resource inference from the example response it already parses (§12).
7. Postman import → surface a warning when non-Bearer auth is downgraded to None, instead of silently dropping it (§12).
8. Contract Health idle state (`phase-6.2.md` P1-1, still open).
9. Give the Validation UI a distinct visual state for "request-level failure" vs. "contract-level drift" so a 401 stops looking like 5 missing fields (§7 — new finding).
10. Cross-project search, matching the multi-project browsing style the sidebar already encourages (§13).

Update `phase-6.2.md` to reflect: V-1 promoted from "unverified" to a confirmed defect (item 1 above); V-2 and V-3 closed as "verified, works correctly"; P2-4 corrected to note the single-request version already ships (§14, §17).

---

## 22. Product-Wide Principles (derived from this pass's findings)

- **A contract that only flows response → resource is half a contract system.** Postboy's response-to-contract direction is genuinely excellent; the request-authoring direction (DTO → body form) needs the same level of care, and the fix is small (§5).
- **Import richness should depend on what's inferable from the input, not on which import path the user happened to choose.** The Postman path and the cURL path both have request bodies to infer from; only one currently does (§12).
- **A UI that silently downgrades information (auth type, duplicate headers) is worse than one that errors.** Every case in this audit where something failed loudly (folder depth, inheritance depth, 422 validation) was more trustworthy than the cases where something wrong rendered silently (§11, §15).
- **"Unverified" is not the same as "fine" — and it's also not the same as "broken."** This pass converted three of the baseline audit's four honestly-flagged-unverified items to a definite answer (two "works," one "broken") specifically because the baseline audit was disciplined about naming what it hadn't checked (§5–§7, §17).
- **A generic client-side error message is a missed teaching moment.** Both network-layer failures found in this audit (path params, protocol mismatch) had a specific, knowable cause available to the code that the UI chose not to surface (§2, §4, §15).

---

## Appendix: Screenshot Index

- `dto-body-form-empty.png` — the headline finding: `POST /auth/login`'s 2-field DTO attached, Body/Form tab rendering zero rows; duplicate `Content-Type` header also visible in this same capture's Headers tab.
- `fork2-login-response.png`, `fork2-login-success.png` — real 200 login response used to seed the drift test in §7/§9.
- `fork2-extract-dialog.png`, `fork2-after-extract.png`, `fork2-loginresource-editor.png` — the Extract-as-Resource workflow (§9), end to end.
- `fork2-field-click.png`, `fork2-add-field.png` — Resource field-table editing.
- `fork2-product-resource.png`, `fork2-parent-dropdown.png`, `fork2-parent-selected.png`, `fork2-product-with-parent.png` — resource inheritance setup (§6).
- `fork2-cart-parent-options.png`, `fork2-grandchild-error.png` — the single-level inheritance guard firing on a grandchild attempt (§6).
