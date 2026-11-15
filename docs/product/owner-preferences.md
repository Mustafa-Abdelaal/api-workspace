# Owner Preferences

The owner's product taste, written as rules an agent can apply without asking. Each rule names where it came from. A product review that blocks a slice must cite one of these, a [feedback](feedback.md) entry, `PRODUCT.md` or a CLAUDE.md rule; anything else is a suggestion.

Add a rule when the owner decides something that will come up again. Keep the source. If the owner reverses one, rewrite it and say when.

## Experience

1. **Form first, JSON only on request; JSON is never the only view.** Bodies open as typed rows, read-only JSON gets a readable view. (CLAUDE.md Rules 13–14.)
2. **Don't show as editable what won't be kept.** If a value is overwritten by the next sync or never saved, lock it with a reason, or let the user try it without saving and say so. ("No point in making anything editable if we're not gonna persist it", 2026-10-19; "users can try and change things but they don't get saved", 2026-10-20.)
3. **Pick, don't type, when the allowed values are known.** Enums and known values are menus, with an escape for a variable or custom value. (2026-10-20, ENUM-INPUT.)
4. **Postman is the yardstick, not the template.** A Postman user should lose nothing they relied on: import, export, environments, token scripts, Runner habits. Postboy still reads as a contract-first workspace, never "a Postman clone". (2026-10-17 audit decisions; PRODUCT.md Brand Commitments.)
5. **Clean, dense, IDE-like.** No hover-icon clutter on every row; inline editing (double-click to rename) over modals where possible. (Observed preferences, user profile.)
6. **Keyboard shortcuts are identical on web and desktop**, using keys browsers don't reserve. (2026-10-09.)
7. **Switching context should be one action.** Selected environment per person, palette commands, shortcuts; roles too, from a login switcher in the top bar beside the environment picker (2026-10-26, ADR 039).

19. **Layered values say where each one comes from.** Wherever a value can come from more than one layer (project default, environment, personal override), the list shows every value that applies, marks which are the default and which are set here, shows the default a custom value replaces, and the compare view does the same per environment. (*"I can clearly see which variables inside this environment have custom values and which still have the default value"*, 2026-10-26, UX-project-variable-copies.)

23. **Minimal text; the explanation lives on hover.** Notes, hints and banners are an icon, a short label or a coloured marker, with the longer explanation in a tooltip. Nothing a user must read sentence by sentence to use the screen; a sentence on screen is a last resort. **What the short form drops moves into its tooltip, not away:** a chip or icon that replaces a sentence or several chips shows everything they said on hover (*"Make sure when hovering over 'synced' it shows the full details we omitted"*, 2026-11-14, UX-synced-run-view-words). (*"people skip reading long sentences … make the text optional when hovering … keep the UI clean with minimal text"*, 2026-11-10.)
24. **Show a change where it happened, in the field itself.** A difference from a saved value is marked on the row or value that changed (the old value struck through beside the new one, a changed-dot on the row, a coloured edge), with a small revert control on that row; never a separate list of sentences describing changes. (*"old text is shown but scratched instead of being overridden … I didn't mean … lines saying 'What changed …' That's ugly and makes the screen way noisier"*, 2026-11-10.)
25. **A replayed request must be able to authenticate.** If a recording's credentials are hidden or expired, the tab still lets the user pick what to send (the current login or a token of their own); the Auth tab is never disabled, and hidden credentials never mean a guaranteed 401. (*"auth tab is disabled so I can't even use my current token so I can get NOTHING other than 401"*, 2026-11-10.)
26. **Explain product terms and show UI ideas as pictures.** Reports name a feature by what it does ("the quick-request tab" before "Scratchpad"), and a UI proposal comes with a small sketch of the screen. (2026-11-10.)

## Sharing and safety

8. **Personal never leaks into shared.** My selected environment, overrides, local pushes, personal tokens and test values affect only me; teammates' views never change because of my actions. (ENV-01, VAR-01, ADR 036–037.)
9. **Everyone can use everything; editing is the only gate.** Members without edit rights still run Workflows, extract values and use auth, writing to their own overrides. Permission grain stays "may edit this project". ("I want to make workflows usable to anyone", 2026-10-19; ADR 025.)
10. **Secrets are masked wherever others can read them** (history, examples, run history, exports default to leaving credentials out). (UX-workflow-secrets-in-run-history, UX-examples-text-headers, UX-export-roundtrip.)
11. **Guard destructive and production actions without nagging.** Confirm once per login before writing to production; safety nets for mass deletes. ("Let's increase the safety tolerance to 10 instead of 5", 2026-10-19; UX-env-prod-send-unguarded, 2026-10-15.)

20. **Replay what was recorded, exactly, unless the user chooses today's settings, and show every difference.** Re-sending from History is faithful by default; using the current environment, login and headers is a visible choice, and what differs from the recording is shown (see 24 for how), for the user's own edits too. *Revised 2026-11-10: the first build showed the differences as a text list, which the owner rejected.* (*"exact/faithful replay but also give the option to use current environment configs … show them what changed … my biggest worry in the app is being confusing"*, 2026-11-09, UX-history-open-in-tab.)
21. **A control that changes little or nothing says so and why.** An action that is a no-op or only partly applies (a masked value it can't bring back, a value already equal) tells the user what it did and didn't do, never a silent return to the same screen. (*"the history load did literally nothing!"*, 2026-11-09, UX-history-load-into-run-noop.)
28. **Coming back keeps your place.** Switching away from a tab and back restores where the user was (scroll position, opened and folded nodes) as long as the content is the same and the tab stayed open; only new content starts at the top. (*"changed active tab to something else then went back it's always at the top again and they have to scroll down. can we preserve scroll state a bit?"*, 2026-11-14, UX-response-keep-scroll.)
22. **A results area uses all the space it is given, and a focus mode keeps the controls beside it.** The response grows and shrinks with its area, and a full-screen response keeps the request editor on a side menu, so trying inputs never means leaving the large view. (2026-11-09, UX-response-fills-space, UX-response-fullscreen.)

## Sync

12. **Code is the source of truth for synced endpoints; the team layer survives.** The contract, name, description and folder come from the backend; values, notes, auth and examples the team adds are never overwritten. (ADR 038, 2026-10-19.)
13. **Deleted in git means deleted on deploy.** A synced integration resets what it owns, including removing endpoints, behind a mass-delete net. ("Keep it this way where a sync from an integrated project resets everything", 2026-10-19; ENV-01.)

## Scope and process

14. **Build what real projects need.** Scope cuts follow the owner's actual projects (OAuth 2.0 was deferred until a need appeared). Non-goals in `PRODUCT.md` stand: no script engine, no Postman two-way sync, no AI features, no assertion DSL. (2026-10-15 Won't-do list.)
15. **Decide design calls from precedent; demo only true taste calls.** Don't park UX questions the big apps have answered; build a clickable demo when there is genuinely no right answer. (2026-10-09.)
27. **Personal, non-commercial project: fan references are fine.** Postboy is the owner's personal project, not a commercial product, so copyright is not a blocker for fan easter eggs the owner asks for (a faithful Sharingan, a film's whistle). Mention a risk once, then build what was asked. Media the feature needs (a sound, an image) is found online by the agent: prefer a free-licensed version, and fetch the exact original when the owner asks for it; the owner picks by ear or eye before it is committed. *Revised 2026-11-14: the first version said the owner supplies copyrighted media; the owner said "Just find a working version of the sound and other assets online".* (*"It's a personal project not commercial so don't worry about copy rights"*, 2026-11-14, LOGIN-STAGE-MOTION.)
29. **The owner sees new UI before it is built.** A change to what users see goes to the owner as a sketch or clickable demo first, unless it is very simple or the owner already approved that design; precedent (rule 15) still picks the recommended option, the owner confirms it. Design rounds run in their own session, not inside a build or backlog session. Rows waiting for this are marked 🎨 in `priorities.md`. (*"as always for UI stuff I want to see it (as long as it's not very simple or I've already approved it)"*, 2026-11-14.)
30. **Small items are built together.** Small items that change the same screen and files run as one bundle: one plan, one review, one commit, at about medium size (6 to 8 code files). Bugs that need reproducing first, credential or permission changes, public API changes and large items stay on their own. Each part keeps its own backlog entry; the bundle only lists the parts and their order. (*"I feel like we have too many small UI items, can't we merge some of them together so it's faster to implement?"*, then *"merge the items as you see fit"*, 2026-11-15.)
16. **Hands-off development.** The owner reviews outcomes, not steps; anything that removes a manual step from the loop is welcome. ("I want the implementation to be more hands-off", 2026-10-22.)

## Discoverability

17. **Every capability has a visible way in where users look for it.** Hover, typed syntax (`{{` in a name field), double-click, right-click and shortcuts are accelerators, never the only path; a section that lists things has an add control. (The override feature was reachable only by hovering a variable or typing `{{`: *"there's no add buttons or anything"*, 2026-10-22, VAR-OVERRIDE-ADD.)

## Adoption

18. **Every moment of friction is a reason to go back to Postman.** Most users are switchers with Postman (or Apidog) still set up, so a confusing first step or tedious setup loses them, not just slows them. Rank first-hour traps and broken Postman habits above polish of the same size, and prefer zero-setup defaults over a settings step. (*"we should keep the user frustration and annoyance at minimum"*, 2026-10-23.)
