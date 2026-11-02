---
name: visual-guide
description: Produces a committed, screenshot-driven walkthrough of a Postboy flow (e.g. auth, project settings, endpoints, workflows) using Playwright against the real running app, saved under docs/handbook/user-guide/ for the repo and Azure Wiki. Invoke with /visual-guide <module or flow name>, or whenever the user asks for a "visual guide," "screenshot guide," or "picture walkthrough" of part of the app.
---

# Visual Guide — Screenshot Walkthrough Builder

Builds a `docs/handbook/user-guide/visual-guide-<slug>.md` document: real Playwright screenshots of a
live flow, each with a plain-language "click this to do this" caption and an optional collapsed
**⚙ Technical note** for engineers. This is the same process used to build
`docs/handbook/user-guide/visual-guide-getting-started.md` (login/register/project-members) — read that
file once as a reference for tone, structure, and image density before writing a new one.

**This is developer documentation of the real repo, not marketing copy.** Every caption and Technical
note must describe a feature or quirk that is actually implemented today, sourced from the prose guides
or the real source — never something invented, aspirational, or "how it probably works." The other
direction matters just as much: don't quietly drop a real, currently-shipped feature or quirk of the
scoped flow just because it's obscure or awkward to screenshot. If it can't be captured in a picture,
write it up in a Technical note instead of leaving it out — the goal is a document another dev could
read to learn everything the flow actually does, not a curated highlight reel.

## 1. Scope the target

**Batch recapture mode:** invoked with `stale` (or from `phase-complete` / before a release tag), the scope is every row of `docs/stale-screenshots.md` — retake each listed image in place at the guide's established theme and size, re-check its caption, then remove the cleared rows. Skip §4–§5 (the guides already exist).

Otherwise, the invocation argument (or the user's request) names a module or flow — e.g. "endpoints", "workflows",
"variables and environments", "contract health". If it's ambiguous or missing, ask which module, using
the [Canonical Rule Index](../../CLAUDE.md) / `docs/handbook/README.md` module table as the menu of
choices. Confirm scope before capturing anything — a flow like "Endpoints" can mean the whole builder or
just contract creation; pin down the boundary up front so you don't over- or under-shoot.

Once scoped, read (in this order):

1. The existing prose guides for that module: `docs/handbook/user-guide/<module>.md` and
   `docs/handbook/technical/<module>.md` — these are the source of truth for terminology, behavior, and
   the technical mechanism. Never invent a technical claim; only state what these docs (or the source
   code) actually support.
2. The actual frontend source for the screens involved (`frontend/src/pages/`,
   `frontend/src/features/<module>/components/`). You need real button labels, aria-labels, and
   conditional states — not guesses. Grep for the component names referenced in the prose guides if
   unsure where they live.

## 2. Get the app into a screenshottable state

Check what's already running before starting anything new:

```
docker compose ps
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8010/api/health   # backend
FE=$(docker compose port frontend 5173 2>/dev/null | sed 's/.*://'); echo "frontend port: ${FE:-none}"
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:${FE:-5173}/      # frontend
```

- If the `app` container isn't up: `docker compose up -d app` (it serves both the Laravel backend on
  :8010 and is where `docker compose exec app php artisan ...` runs).
- The frontend is the `frontend` Docker service (Vite, Node 22); its host port is `FORWARD_VITE_PORT` (5173
  by default, set in the root `.env`), which `docker compose port frontend 5173` prints. If it isn't up:
  `docker compose up -d frontend` (the first start installs packages; wait until `docker compose ps` says
  `healthy`). Use that port wherever this skill says `:5174`. Don't start a host `npm run dev` on top of it.
- Only stop a container at the end if you were the one who started it this session.

**Seed realistic test data**, don't reuse whatever's already in the dev DB (it accumulates cruft across
sessions — see the CLAUDE.md Tooling Quirks section). Use plausible names/emails (`@example.com`), never
literal placeholders like "test test" or "asdf". Create accounts you need directly via
`docker compose exec app php artisan tinker --execute="..."` (e.g. `App\Models\User::firstOrCreate(...)`
with `Hash::make(...)` — do **not** pass an `id`, the model auto-generates its own ULID) when a flow needs
a *pre-existing* second account (e.g. "invite an existing user" needs someone to already exist before you
demo the search-and-pick path). To sign in as an account that already exists, run `scripts/dev-login.sh <email>` from the repo root
(`--project "<name>"` lists a project's members) and paste its `token_tab_login` value into the login
screen's **Token** tab; sign out when done, and don't mint tokens with tinker. Flows that create their own state through the UI (register, create
project, invite-by-email) should be driven through the UI itself, live — that's what makes the
screenshots authentic, not staged.

Check any relevant feature flags before assuming a path is reachable (e.g. registration is gated by
`REGISTRATION_ENABLED` in `backend/.env` — grep it rather than assuming either way).

## 3. Capture screenshots with Playwright

Load the browser tools if not already available: `ToolSearch("playwright browser")`. Set a consistent
viewport once per session: `browser_resize({width: 1280, height: 900})`.

**Loop, per screen/state:**
1. `browser_navigate` / interact to reach the state.
2. `browser_snapshot` to get current refs and confirm you're actually in the state you think you're in.
3. `browser_take_screenshot` — full-page (`fullPage` omitted, whole viewport) for the *first* orientation
   shot of a brand-new screen; a cropped `target=<ref>` shot (the smallest container that still has full
   context — usually a card or panel `<div>`, not a single input) for every close-up after that. This
   matches what the user asked for: full preview only when useful, cropped/focused otherwise.
4. Save directly to the final path — pass the **absolute path** as `filename`, e.g.
   `/home/.../docs/handbook/user-guide/images/<slug>/07-thing.png`. Don't screenshot to the repo root and
   move it after; the tool writes wherever you tell it to.
5. Number files sequentially in narrative order (`01-`, `02-`, …) — the numbers are the story order, not
   a capture-order artifact, so plan the sequence before you start if the flow branches (e.g. two ways to
   do the same thing, like Case A/Case B in the getting-started guide).

### Known gotcha: silent no-op clicks

`browser_click` and `browser_press_key` on this app's Base UI components (Tabs, Select, hover-revealed
icon buttons, and some plain `<button>`s) sometimes silently do nothing — no error, the tool reports
success, but the next `browser_snapshot` shows the *pre-click* state unchanged. This bit tab switches,
a sidebar "+" button, an autocomplete result row, and even a plain form's Enter-to-submit during the
getting-started guide.

**Always verify the click actually landed** — re-snapshot (or check `browser_network_requests` for the
expected request) right after any interaction meant to change route, tab, or server state, *before*
screenshotting it. If it didn't land, don't retry `browser_click` blindly — fall back to
`browser_evaluate` and dispatch it directly against the real DOM node:

```js
() => {
  const el = document.querySelector('button[aria-label="..."]') // or match by textContent
       ?? Array.from(document.querySelectorAll('[role="tab"]')).find(x => x.textContent.trim() === 'Members');
  if (!el) return 'not found';
  el.click();
  return 'clicked';
}
```

For a form that should submit on Enter but doesn't via `browser_press_key`, dispatch a real
`KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true})` the same way. This has been
reliable every time the native event wasn't; prefer it the moment a snapshot shows a click "didn't take."

### Sensitive values (passwords, tokens)

When a flow reveals a secret (a temp password, a token), read it back from the `browser_snapshot`
textbox/code content (not by guessing), and reuse the exact value for the next step (e.g. logging in as
the invited user). Screenshot the masked state first, then the revealed state — showing both is part of
the story (masked-by-default is a real security behavior worth documenting, not an accident to crop out).

## 4. Write the guide

File: `docs/handbook/user-guide/visual-guide-<slug>.md`. Structure, in order:

1. **H1 title** — plain description, not a restatement of the module name alone (e.g. "Getting Started —
   A Visual Walkthrough", not just "Auth").
2. **One-line framing** of what this covers, plus a link back to the companion prose guide(s) for the
   full reference: `see the [X guide](x.md)`.
3. A **"How to read this page"** callout (blockquote) explaining the technical-note convention once, so
   it doesn't need repeating per-section. Copy the wording from `visual-guide-getting-started.md` verbatim
   unless it's genuinely inaccurate for this guide.
4. **H2 sections** matching the flow's real stages (not one section per screenshot — group multiple
   screenshots under one narrative step where they belong together, e.g. "empty → filled → submitted").
5. Per screenshot: the image, then 1–3 sentences of plain-language instruction in second person
   ("Click **X** to do Y"). Bold UI labels exactly as they appear on screen.
6. Where there's real mechanism worth knowing (not just restating the picture), add:
   ```markdown
   <details>
   <summary>⚙ Technical note</summary>

   ...concise, sourced from the technical/*.md doc and/or actual code, never invented...
   </details>
   ```
   Skip it entirely for steps with nothing non-obvious to say — don't pad every section with one for
   symmetry.

Image references are relative: `images/<slug>/NN-description.png`.

## 5. Wire it into the repo

- **`.gitignore`** — confirm `!docs/handbook/**/images/**` already exists (it was added when the
  getting-started guide shipped, negating the blanket `*.png` ignore rule for exactly this tree). If a
  future generic ignore rule breaks this, re-add the exception rather than converting images to a
  different format.
- **`docs/handbook/README.md`** — this has a running list of visual guides in its intro section (added
  when getting-started shipped). Add a one-line entry for the new guide there.
- **Companion prose guide(s)** — add a `> Prefer pictures? [<title>](visual-guide-<slug>.md)` callout
  near the top of the relevant section in `docs/handbook/user-guide/<module>.md` (and
  `technical/<module>.md` if it makes sense there too).
- **`.claude/skills/docs-sync/SKILL.md`** Active Documents table already has rows for
  `docs/handbook/user-guide/visual-guide-*.md` and `docs/stale-screenshots.md` — no edit needed unless
  one is missing (re-add it if so). If this guide retook any image listed in `docs/stale-screenshots.md`,
  remove that row.

## 6. Verify before reporting done

- Confirm every image path referenced in the new `.md` file actually exists on disk (a quick shell loop
  works: extract `images/...\.png` references, `[ -f "$p" ]` each).
- Delete throwaway/debug screenshots that never made it into the final doc — don't leave them in the
  images folder.
- `git status --porcelain` on the new images dir and confirm nothing under it shows as ignored
  (`git add -n <dir>` should list every file; if it lists fewer than expected, the gitignore exception
  isn't matching — fix it, don't work around it by renaming files).
- Stop what you started (CLAUDE.md §1a "Stop what you start"): close the Playwright browser, stop a dev
  server (Vite) you started, and `docker compose stop` if the containers were down when you began
  (after any commit). Leave containers that were already running as they were.
- Report: new/modified files, and whether any test data (seeded users/projects) is still sitting in the
  dev DB that the user might want cleared — don't delete it yourself without asking, it's their local DB.

Never commit anything — stage-ready only, per the repo's standing git discipline. Only commit if the
user explicitly asks.
