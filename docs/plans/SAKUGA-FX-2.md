# SAKUGA-FX-2 — Anime effects, round two: levels, 65 effects, sound and a Tune panel

Planned against: 40a954f5
Prototype: `docs/prototypes/sakuga-fx-demo/` (open `index.html` by double-click). It is the visual and audio reference for every effect named here; where this spec and the demo differ, this spec wins.
Size: L in total, built as eleven slices of size S or M (section 6).
Status: slice 1 built (`e3a6d190`); slice 2 built (`6f07c8e5`: level picker, Sound switch, Profile section, power-up, Bold-and-up boost for the nine; its release-gate e2e spec was written but is run at the end of the night run, with the live walk in slice 11); slice 3 built (`b74eb326`: the Tune it panel on Profile); slice 4 built (Send, response and loading; `skeleton-in` and `load-done` fire from `ResponseViewer`, which owns the panel); slice 5 built (tabs and Search everywhere: `tab-switch`, `tab-open`, `tab-close` fire from `TabBar`, the search effects from `CommandPalette`; `rows` is a new effect option for `search-results`; `tab-switch` plays from an effect on the active tab so shortcuts and sidebar clicks count; the row pop-in for `search-results` is left out, the effect is canvas marks only); slice 6 built (sidebar tree: the eight effects fire from `EndpointRow`, `FolderRow`, `FolderTreePanel`, `EndpointSelectionBar` and `ProjectNavItemRenameInput`; the Undo effect plays on the pressed toast button through `lib/sakuga/playUndo.ts`, folder delete and rename fire from `FolderRow` (not `FolderTreePanel`), the selection bar has no bulk delete, so `delete` has no caller there; the six other Undo toasts (`ExampleManager`, `FieldTable`, `GlobalVariablesPanel`, `ScenarioSuiteEditView`, `ScenarioSuitePanel`, `ExtractResourceDialog`) are wired in slice 9, one `playUndo(event)` line each); slice 7 built (typing, focus, variables and copy: `type-key`, `type-enter` and `focus-ignite` fire from `VariableInput` and `components/ui/input.tsx` through the helpers in `lib/sakuga/caret.ts` (`playAtCaret`, `playTypeEnter`, `playFocusIgnite`), which return at once below Bold and measure the caret only while the effect's visual is on; `type-enter` fires from `VariableInput`'s unconsumed Enter, so `URLBar` gets it without a second call; `var-resolve` and `var-missing` fire from an effect in `URLBar` that only counts typed changes and newly added names; `copyToClipboard(text, anchor?)` plays `copy-pop`, and the cURL menu hands its button to `onCopyCurl` and `onCopySnippet`; the shortcut copy has no button, so it plays nothing, and the copy buttons of the response, variable values, the journal, the Profile token and the import reports are left for slice 9; new options `char`, `caret` and `shake`); slice 8 built (request editors and controls: `method-change` fires from `MethodSelector` on the select's wrapper with the method colour and name; `subtab-switch` fires from the tab strip in `RequestEditors` (where the tab buttons are, not `showSubTab`) and from `showSubTab` for links that open a tab; `row-add`, `row-remove`, `tick` and `untick` fire through `lib/sakuga/playRow.ts` from `ParamsEditor`, `HeadersEditor`, `FormBodyEditor` (also its nested Add field / Add item), `UrlencodedBodyEditor` and `MultipartBodyEditor` (rows carry `data-kv-row`, editors `data-kv-editor`); `untick` also on `FieldRow` and `NewFieldRow`; `token-refresh` fires on the "Get new token" button in `RequestPanel` and `OAuth2AuthFields` once the token is stored; art in `lib/sakuga/effects/editors.ts`); slice 9a built (chrome, first half: `menu-toggle` fires from the account menu and the environment picker in `TopBar` through `lib/sakuga/playChrome.ts` (the environment picker stays quiet on the close that follows choosing an environment); `env-switch` from a watcher on the active environment id in `TopBar`, so the picker, Search everywhere, the Variables panel, the shortcut and the scratchpad dialog all play it (quiet for the first load, a remount, first-run adoption, No Environment, and a switch back within 3 s, which is a server rollback, except back onto a Production-like environment, which always plays; waits for the environment list that holds the new one), with the environment colour, name, `prod`, the top bar as `bar` and, for Production-like names, the bar as `shake`; `dialog-open` and `dialog-close` from a `DialogEffects` child inside the popup of `components/ui/dialog.tsx` (open once on mount, close when Base UI marks the fading popup `data-closed`; every dialog except confirmations and Search everywhere: `DialogContent` takes `effects={false}`, which `AlertDialogContent` (built on `DialogContent`) and `CommandPalette` pass, because confirmations stay plain and Search everywhere has its own `search-open` and `search-choose`); `sign-in` from `LoginPage` after `stageRef.enter()` on the card with `first` from `isFirstSignInOfSession()` (the login light is now `z-[99]`, under the effects canvas, so the effect shows over it); `sign-out` from `useGuardedLogout` on the account button, fire and forget; art in `lib/sakuga/effects/chrome.ts`); slice 9b built (`file-drop` from `ImportEntrypointDialog` for a drop that holds a `.json` file; `import-done` from `ImportPreviewDialog` and `OpenApiImportDialog` through `lib/sakuga/useImportDoneEffect.ts`, not for "Already up to date"; `empty-appear` from `EmptyState` and from `ResponseViewer`, once per appearance per tab (`announcedEmptyTabs` in `executionStore`); `first-welcome` on the first-run auto-open, once per browser; `sync-push` from `lib/sakuga/useSyncPushEffect.ts` in `FolderTreePanel` (not `EndpointPanel`, which nothing renders), quiet on the first list, on another project and while a dialog is open; `readiness-change` from `IntegrationReadiness`, quiet when the last gap closes because the list is gone; the Undo toasts, including the removed environment variable one in `useEnvironments`; `copy-pop` on the response, small value, journal, Profile token and import report copy buttons; art in `lib/sakuga/effects/chrome.ts`); slice 10 built (`4aa1f634`: Workflow run, stop, reorder, step combo and green streak); slice 11 open: the `DESIGN.md` section is written, the live walk is **not done** (see the walk handover under slice 11).
UI: yes. The owner has seen and approved the design in the demo (owner preference 29 is met).

> **Read this first**
> - **What it is.** Postboy already has nine small "Sakuga" hit effects behind one on/off switch (`frontend/src/lib/sakuga/`). This work turns that switch into a **level picker**, adds **56 more effects** on everyday actions, a **sound** layer, and a **Tune it** panel where each user can turn single effects and sounds on or off.
> - **Words used in this spec.**
>   - *Effect*: one short animation tied to one action, named by an **id** such as `tab-switch`. The id is the `EffectKind` string in code.
>   - *Level*: how loud all effects are: **Off**, **Subtle** (the nine shipped effects exactly as they are today), **Bold**, **Go crazy**, **Anime opening**.
>   - *Wanderer* is the light theme (desert day, hand-drawn ink and dust, drawn "on twos": each frame held 40 ms). *Duelist* is the dark theme (desert night, ice-cyan shards, gold trim, scan lines, smooth motion).
>   - *Frequency*: **constant** (many times a minute), **often** (many times an hour), **rare** (a few times a day).
>   - *Recipe*: one synthesized sound (for example `swish`). Several effects share a recipe.
>   - *Choke*: the sound rule that a new start of the same effect cuts the old one (6 ms fade) instead of waiting for it.
> - **Rules that never bend.** Reduced motion turns every visual off. An effect never delays a state change, never blocks or steals input, never moves focus, and never hides dialog or response text for more than one frame. No reward ever grows with the number of requests sent (owner preference 20). Every sound starts the instant its action happens (owner preference 21).
> - **How to build it.** Slices in section 6, in order. Slice 1 is the base everything else needs. Each slice lists its files, its effects and the tests that prove it is done.

## 1. The owner's words

From `docs/product/feedback.md`, all dated 2026-11-26:

1. After trying the shipped effects in production: *"THEY'RE SO SUBTLE !! and for very specific events I guess ! … I might make those the default with anime effects off tbh. I want effects for even the very mundane stuff like switching active tab, writing something, search animations... etc. Go crazy !"*
2. After the first demo (41 effects): *"I LOVE EVERYTHING ABOUT IT!!!! That's EXACTLY the sorta thing I wanted !!!!! Now that you know my taste better, do you think you can do better/more?"*
3. After the second demo: *"Drop the mascot I don't like it. Combo on the send button doesn't really make sense as I don't want to ENCOURAGE sending too many requests (I like the idea but idk maybe applied somewhere else?). Sound design is a mixed bag, some are annoying peeps and poops, but some are satisfying like typing sounds. … the new ones don't register until the first one finishes … it should always start the sound on the action and if an ongoing one isn't finished it's just cut so the new one can begin instantly."*
4. After the third demo: *"I LOVE it! Just bring back the heptic sounds when hovering over endpoints in the submenu and then lock everything in with full design and details ready to implement it (bring it high into the backlog as something impressive for the users)"*

The owner preferences that follow from these (`docs/product/owner-preferences.md`): 19 (effects should be obvious and may sit on mundane actions), 20 (never reward or encourage sending more requests), 21 (every sound plays the instant its action happens; pitched beeps annoy, typing-style clicks satisfy), and 31 (an experimental look ships behind a switch that is off by default).

What was dropped on purpose: the mascot (quote 3) and the combo counter on the Send button (quote 3, preference 20). Neither may come back in any slice.

## 2. What ships

### 2.1 The setting model

| Setting | Values | Default | Stored where |
| :--- | :--- | :--- | :--- |
| Anime effects level | `off`, `subtle`, `bold`, `crazy`, `anime` | `off` | `localStorage['animeEffects']`, per browser, beside `theme` |
| Sound | on or off | off | `localStorage['animeSound']` = `'on'` / `'off'` |
| Sound volume | 0 to 100 | 25 | `localStorage['animeSoundVolume']` |
| Tune choices | per effect: on/off and strength 0–150 %; per sound: on/off; step combo on/off; green streak on/off | everything at its catalogue default (section 3) | `localStorage['animeTune']` as JSON |

- **Migration.** Today `animeEffects` holds `'on'` or `'off'` (`lib/sakuga/setting.ts`). `'on'` reads as `subtle`, so nobody who turned effects on sees a change until they pick a louder level. Anything unreadable reads as `off`. Every read and write sits in `try/catch`, as `setting.ts` already does.
- **State ownership (CLAUDE.md Rule 5).** These are UI state, so they live in `useUIStore` (`lib/store.ts`) as `animeLevel`, `animeSound`, `animeVolume`, `animeTune`, with setters that also write `localStorage`. The boolean `animeEffects` is replaced by `animeLevel`; `animeEffects` stays as a derived selector `animeLevel !== 'off'` only if a caller still needs it. `resetUIStore()` removes all four keys.
- **Level meaning.**
  - *Subtle*: exactly today's nine effects, same counts, speeds, colours and lettering (the existing `kinds.test.ts` and `engine.test.ts` stay green unchanged). No new effect plays at Subtle.
  - *Bold*: the nine made clearly bigger (multipliers in section 4.3), plus every new effect whose catalogue default is on.
  - *Go crazy*: Bold turned up again: screen shake on failures, speed lines, flashes, lettering on more effects, ink splashes (Wanderer) and chromatic split (Duelist).
  - *Anime opening*: Go crazy plus, on rare big moments only (run pass, run fail, theme switch, the level going on, first sign-in, import done), full-frame impact art, long speed-line sweeps, a big Japanese title card and, on run pass and run fail, a slow-motion freeze frame.
- **Sound** is independent of the level picker: it has its own switch, off by default. Sounds follow the level gate (a new effect cannot sound at Subtle, because it does not play there) but ignore the visual rate limits (section 4.6).

### 2.2 Where the controls live

- **Account menu** (avatar, `components/workspace/TopBar.tsx`): today's "Anime effects (Beta)" switch under "Toggle theme" becomes a small radio group with the five levels, then a **Sound** switch. This is the quick path, next to the theme toggle, as today.
- **Search everywhere** (`components/workspace/CommandPalette.tsx`): the "Toggle anime effects" command becomes **Anime effects: next level** (cycles Off → Subtle → Bold → Go crazy → Anime opening → Off) and a new **Toggle anime sound**.
- **Profile page** (`pages/ProfilePage.tsx`): a new **Anime effects** section holding the level picker, Sound switch, volume slider and the **Tune it** panel.
  - Why Profile: Postboy has no separate Settings page; Profile already holds the user's personal display choices and the Anime effects switch in its header (`components/AnimeEffectsToggle.tsx`). VS Code, Slack and GitHub all keep per-item appearance tuning on a settings page and only the quick toggle in the menu. The Tune panel is long (65 rows), so it does not fit a menu or dialog.
- **Tune it panel**: two lists grouped by frequency. *Effects*: a checkbox and a strength slider (0–150 %, step 5) per effect. *Sounds*: a checkbox and a **Play** button (audition) per sound, plus All on / All off / Defaults. Two extra switches: **Step combo** and **Green streak**. A **Reset** button. An **Export settings** button downloads `postboy-sakuga-settings.json` (the same shape as the demo's export) for the owner to share as a spec.
- The Profile and Admin page header button (`AnimeEffectsToggle.tsx`) stays a one-click toggle: Off ↔ the last level used (Subtle the first time).

### 2.3 Rules every effect follows

- **Never in the way.** Effects are fire-and-forget: callers write `void playEffect(...)` after the state change, never `await` it. The canvas is `pointer-events-none`. DOM changes are transform and opacity only, through Tailwind classes, so layout never shifts.
- **Reduced motion wins.** With `prefers-reduced-motion: reduce`, no visual effect plays at any level and the level picker is disabled (as the switch is today). Sound may still play (section 7, decision 2).
- **Short.** Subtle keeps the 400 ms ceiling. Bold and Go crazy run up to about 700 ms. Only Anime opening moments run longer (title card 1.1 s, freeze frame ≤ 600 ms).
- **No reward for volume** (preference 20). The only counters are the step combo (inside one run) and the green streak (fully passing runs), section 3.2.

## 3. The effect catalogue

### 3.1 Every effect

How to read the table:
- **Id** is the `EffectKind` string. The nine rows with **Min level** "Subtle" exist today; the rest are new and play from **Bold** up.
- **Real trigger** names the file (under `frontend/src/`) and the handler where `playEffect` is called. Each named file and handler was checked to exist at the commit above; where the row says "new", the handler is to be added. "New control needed" means the demo invented a control the app does not have; the row says what to do instead.
- **Wanderer** and **Duelist** describe the Bold look. Subtle draws the shipped nine exactly as today; Go crazy and Anime opening add what section 4.3 lists. The demo's `effects.js` and `effects2.js` hold the exact particle counts, speeds and colours for each id: port them as they are.
- **Sound recipe (default)** names the recipe from section 4.5 and whether that sound is on when the user first turns Sound on. `none` means the effect has no sound.
- **Effect default** is whether the effect is ticked in Tune it before the user changes anything. Constant-frequency visuals that only decorate start off; their sounds can still be on (typing, the tree hover tick).

| Id | Real trigger (file and handler) | Freq | Wanderer | Duelist | Sound recipe (default) | Effect default | Min level |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `send-ok` | `components/request/SendButton.tsx` result effect (exists) | often | Terracotta brush flicks and sand puffs, on twos. | Cyan shards and gold sparks, smooth. | hit (off) | on | Subtle |
| `send-fail` | `components/request/SendButton.tsx` result effect (exists) | often | Long heavy ink strokes in the danger red and dark dust; the button shakes. | Big red shards and two flickering glitch scan lines; the button shakes. | crack (off) | on | Subtle |
| `save` | `features/request/components/SaveStatusIndicator.tsx` saving→saved (exists) | often | A few dust puffs and four short flicks. | Eight shards and six sparks. | thock (off) | on | Subtle |
| `run-charge` | `features/scenarios/components/ScenarioRunView.tsx` finished-step count effect (exists) | often | Eight dust strokes gather inward onto the step. | Eight cyan shards gather inward onto the step. | hit (off) | on | Subtle |
| `run-pass` | `ScenarioRunView.tsx` `finishEffect()` (exists) | rare | Fourteen accent strokes, ten dust puffs, ink lettering ズバッ! tilted. | Sixteen cyan shards, ten gold sparks, glowing lettering ズバッ!. | impact (on) | on | Subtle |
| `run-fail` | `ScenarioRunView.tsx` `finishEffect()` (exists) | rare | Heavy red ink strokes, dark dust, ink lettering ガシャン!; banner shakes. | Big red shards, two glitch scan lines, glowing lettering ガシャン!; banner shakes. | impactFail (on) | on | Subtle |
| `toast` | `components/ToastEffects.tsx` (exists) | often | Six dust puffs kicking up from the toast’s lower edge. | Two scan lines framing the toast and four sparks. | tap (off) | on | Subtle |
| `tick` | `FieldRow.tsx` / `NewFieldRow.tsx` Required and Nullable (exists); add `HeadersEditor.tsx` `onCheckedChange`, `ParamsEditor.tsx` and `FormBodyEditor.tsx` row checkbox `onChange` when checked | constant | Four tiny flicks and one dust puff. | Four tiny shards and one spark. | tap (off) | on | Subtle |
| `theme` | `lib/sakuga/useThemeEffect.ts` (exists) | rare | Dust puffs and strokes, ink lettering シュン!. | Three wide scan lines sweeping, shards, sparks, glowing lettering シュン!. | theme (on) | on | Subtle |
| `tab-switch` | `lib/store.ts` `setActiveTab` callers: `TabBar.tsx` `onActivate`; anchor = new tab, `from` = old tab element | often | An ink brush swipe travels along the tab bar from the old tab to the new one, a dust puff lands on the new tab. | A glowing cyan slash with a gold afterline travels from old to new tab, a spark puff lands. | swish (off) | on | Bold |
| `tab-open` | `TabBar.tsx`: a tab id that was not in the previous render (one `useEffect` on the tab id list) | often | The tab pops in; an ink dash runs along its top edge with a small burst of flicks. | The tab pops in; two scan lines flick top and bottom and shards fan out. | swish (off) | on | Bold |
| `tab-close` | `TabBar.tsx` `TabCloseButton` `onClick`, `onAuxClick` middle click, context menu Close; play before `closeTab` | often | Two ink strokes cross the tab out (an X) while dust puffs drop away. | The tab shatters into falling cyan and red shards with a flicker. | thock (off) | on | Bold |
| `type-key` | `features/request/components/VariableInput.tsx` `handleChange` (every VariableInput, incl. the URL bar) and `components/ui/input.tsx` `onInput`; anchor = caret point | constant | A tiny ink fleck and a dust speck float up from the caret, on twos. | A micro shard and a gold spark pop off the caret. | type (on) | off | Bold |
| `type-enter` | `features/request/components/URLBar.tsx` `handleUrlKeyDown` Enter; `VariableInput.tsx` `onKeyDown` Enter | often | A bold ink slash runs under the input, with a ring and a burst of flicks at the caret. | A scan line sweeps the input, a ring and shards fire at the caret. | thock (on) | on | Bold |
| `focus-ignite` | `VariableInput.tsx` `onFocus` and `components/ui/input.tsx` `onFocus` | constant | An ink brush underline is drawn left to right under the field. | A cyan glow line charges along the bottom edge and corner brackets close in. | tap (off) | off | Bold |
| `search-open` | `components/workspace/CommandPalette.tsx` `open` turning true (effect on the prop) | often | Three dust ripples spread from the search field and an ink swipe crosses the top edge. | Five scan lines sweep down the panel with a cyan ring from the field. | whoosh (off) | on | Bold |
| `search-key` | `CommandPalette.tsx` `setQuery` from the input `onChange`; anchor = caret point | constant | Ink flecks fly up from the caret. | Two gold sparks and a shard fly off the caret. | type (on) | off | Bold |
| `search-results` | `CommandPalette.tsx` results list on FIRST open only (not per keystroke, see the note) | often | Rows pop in one after another, each with an ink dash at its left edge. | Rows pop in staggered, a cyan scan line crosses each. | none | on | Bold |
| `search-move` | `CommandPalette.tsx` `listKeyDown` ArrowUp/ArrowDown | constant | A short ink slash follows the highlight from the old row to the new one. | A cyan slash chases the highlight with a gold tick at the new row. | tap (off) | off | Bold |
| `search-choose` | `CommandPalette.tsx` the run-and-close path before `onOpenChange(false)` | often | A burst of ink strokes and dust from the chosen row with a ring. | Shards and sparks burst from the row, brackets lock on. | hit (off) | on | Bold |
| `folder-toggle` | `features/folders/components/FolderRow.tsx` `toggleExpanded()` | often | An ink brush sweeps across the row (left to right on open, right to left on close) with dust behind it. | Two scan lines sweep the row with a spark at the chevron. | swish (off) | on | Bold |
| `endpoint-select` | `features/endpoints/components/EndpointRow.tsx` row `onClick` | often | Four ink corner marks are drawn closing in on the row. | Cyan HUD brackets converge on the row and lock with a spark. | tap (off) | on | Bold |
| `tree-hover` | `EndpointRow.tsx` and `FolderRow.tsx`: new `onPointerEnter` on the row | constant | A short ink dash is drawn under the row’s start. | A flickering scan segment and one spark at the row’s edge. | type, the haptic tick (on) | off | Bold |
| `method-change` | `features/request/components/MethodSelector.tsx` `onValueChange`; colour = method colour | often | Ink strokes and a ring in the new method’s colour; the select flashes that colour. | Shards in the method colour with a scan line; the select flashes that colour. | swish (off) | on | Bold |
| `subtab-switch` | `features/request/components/RequestPanel.tsx` `showSubTab()`; `components/response/ResponseViewer.tsx` view tab buttons | often | A short ink swipe under the tab strip and a few flicks. | A thin cyan slash along the underline and two shards. | swish (off) | on | Bold |
| `send-hover` | `SendButton.tsx` new `onPointerEnter` (Bold+ only) | often | Dust strokes gather onto the button while it warms with an orange glow. | Cyan shards converge and the button pulses with a cyan glow. | tap (off) | off | Bold |
| `send-press` | `SendButton.tsx` new `onPointerDown` | often | The button squashes on twos; a dust ring puffs out. | The button squashes smoothly; a cyan ring and shards pop. | thock (off) | on | Bold |
| `response-slam` | `components/response/ResponseViewer.tsx` status line, when a new response id arrives | often | 2xx a gentle ink burst; 3xx a swipe; 4xx and 5xx heavy red or amber ink with a panel shake, big status number at Go crazy. | 2xx cyan frame and shards; 4xx/5xx heavy shards, panel shake, chromatic split and impact frame at Go crazy. | by status: hit (2xx/3xx), crack (4xx), impactFail (5xx) (off) | on | Bold |
| `response-glitch` | `components/response/ConnectionFailure.tsx` on mount (status 0) | rare | Hand-scribbled ink static flickers over the response panel while it shakes. | Cyan and magenta glitch bars and scan lines flicker with a chromatic split; the panel shakes. | crack (on) | on | Bold |
| `copy-pop` | `lib/clipboard.ts` `copyToClipboard()` success; new optional `anchor` argument, callers in `URLBar.tsx`, `RequestPanel.tsx`, `ScratchpadPanel.tsx`, `CurlPreviewPanel.tsx`, `MembersTab.tsx` | often | A small dust ring and three flicks float up. | A tiny cyan ring and gold sparks float up. | tap (off) | on | Bold |
| `row-add` | `ParamsEditor.tsx` `addRow()`, `HeadersEditor.tsx` `addHeader`, `FormBodyEditor.tsx` add; anchor = the new row (next frame) | often | The row pops in; an ink line is drawn under it and dust puffs at the left. | The row pops in; a scan line sweeps across and brackets flick on. | swish (off) | on | Bold |
| `row-remove` | `ParamsEditor.tsx` `removeRow()`, `HeadersEditor.tsx` "Remove header", `FormBodyEditor.tsx` remove; play before removal | often | A strike-through ink slash cuts the row, dust poofs away. | The row shatters into falling red shards with a scan flicker. | thock (off) | on | Bold |
| `untick` | same checkboxes as `tick`, when unchecked | constant | Dust flicks pull inward to the box and a ring shrinks into it. | Shards implode into the box with a shrinking ring. | tap (off) | on | Bold |
| `row-pickup` | `features/folders/components/FolderTreePanel.tsx` `handleDragStart`; `ScenarioSuiteEditView.tsx` `onDragStart` (request key-value rows have no drag today) | often | Ink ticks flick off the row’s corners and dust puffs under it. | HUD brackets lock on and sparks rise from the row. | tap (off) | on | Bold |
| `row-drop` | `FolderTreePanel.tsx` `onDragEnd`; `ScenarioSuiteEditView.tsx` `handleDragEnd` with a real move | rare | A dust ring at the row’s bottom and short impact strokes. | A scan line and shards radiate from the landing edge. | thock (off) | on | Bold |
| `menu-toggle` | `components/workspace/TopBar.tsx` account `DropdownMenu` and environment menu `onOpenChange` | often | Open: an ink slash drops down the menu edge with dust from the avatar. Close: dust pulls back in. | Open: scan lines sweep down the menu with a cyan ring. Close: shards implode into the avatar. | swish (off) | on | Bold |
| `dialog-open` | `components/ui/dialog.tsx` `DialogContent` mount (one place covers every dialog) | often | An ink frame is drawn growing out from the dialog; dust bursts at its four corners. | HUD brackets converge on the dialog corners with a scan line across its top. | whoosh (off) | on | Bold |
| `dialog-close` | `components/ui/dialog.tsx` `DialogContent` unmount / `onOpenChange(false)` | often | The ink frame shrinks back and dust pulls inward. | The frame collapses and shards implode to the centre. | swish (off) | on | Bold |
| `fx-power-up` | new hook `lib/sakuga/usePowerUpEffect.ts` on the level going from Off to anything (avatar menu, Profile, Search everywhere) | rare | Dust and ink gather onto the switch, then burst with two rings and ゴゴゴ lettering. | Cyan shards gather, then burst; two rings and a window-wide scan line fire. | power (on) | on | Bold |
| `scroll-bump` | `components/response/ResponseBodyView.tsx` scroll container and `FolderTreePanel.tsx` tree: new `onWheel` at an edge | rare | A row of dust puffs rises at the edge and the content gives a small rubber bump. | A flickering cyan scan line lights up the edge with sparks bouncing off it; content bumps. | thock (off) | off | Bold |
| `run-start` | `ScenarioRunView.tsx` `runAll` button | often | Ink speed lines flick off the Run button with dust. | Shards converge on the button, then two scan lines fire. | whoosh (off) | on | Bold |
| `env-switch` | `TopBar.tsx` `handleEnvChange()`; heavy red when `isProductionLikeEnvironment(name)` (`lib/environmentName.ts`) | rare | An ink brush band sweeps the top bar in the environment’s colour; Production gets heavy red strokes and dust. | A HUD blade sweeps the top bar in the environment colour with a hex ring on the pill; Production adds red glitch scan lines. | whoosh (on) | on | Bold |
| `var-resolve` | `URLBar.tsx`: a `{{name}}` newly present in the draft URL that resolves (compare with `hooks/useUnresolvedVariablesForActiveRequest.ts`) | often | An ink check mark is brushed over the chip with a small enso ring. | HUD brackets lock onto the chip and a cyan check is drawn. | tap (off) | on | Bold |
| `var-missing` | `URLBar.tsx`: a name newly added to `useUnresolvedVariablesForActiveRequest()` | rare | A wobbly amber ink underline scribbles under the chip, the field gives a short shake. | An amber warning triangle is drawn in HUD blades, hazard glitch bars flicker, the field shakes. | crack (on) | on | Bold |
| `sync-push` | new control needed: no push event reaches the browser today. Detector in `features/endpoints/components/EndpointPanel.tsx`: endpoints query refetch that adds synced rows (`EndpointSourceBadges` source) the client had not seen | rare | Ink brush strokes stream in from the top right to the sidebar like paper slips; new rows pop with a ring. | A data packet blade streams in and shards converge on the sidebar; new rows lock on with brackets. | whoosh (on) | on | Bold |
| `sync-conflict` | new control needed: the app has no sync conflict (ADR 038: the source layer is read-only). PARKED: built in the engine, wired only if a conflict state ever ships | rare | Two ink blades clash in an X over the row with a burst of amber and red strokes; the row shakes. | Red and cyan blades cross over the row with sparks and glitch bars; the row shakes. | crack (on) | parked | Bold |
| `readiness-change` | `features/projects/components/tabs/IntegrationReadiness.tsx` ready count changing between renders | often | Up: ink flicks rise off the number with a ring. Down: dust and strokes sink. | Up: cyan sparks and a hex ring climb. Down: red shards drop and a ring implodes. | tap (off) | on | Bold |
| `file-drop` | `features/request/components/ImportEntrypointDialog.tsx` `handleDrop` | rare | A heavy ink stamp: ring, flat dust along the bottom and short impact strokes; the zone bounces. | HUD brackets snap onto the zone, shards fly out and a scan line crosses. | stamp (on) | on | Bold |
| `import-done` | `components/workspace/ImportPreviewDialog.tsx` result report (`ImportChangesReport heading="What changed"`) mount; `OpenApiImportDialog.tsx` success | rare | A big ink check mark is brushed, petals and dust drift down. | A cyan check is cut by a blade, a hex ring expands and data shards rain down. | impact (on) | on | Bold |
| `sign-in` | `pages/LoginPage.tsx` `useLogin` success (both tabs); title card only for the first sign-in of the browser session | rare | The login card dissolves into dust, two ink bands part sideways like curtains. | HUD brackets collapse on the card with an unlock scan; a ring rises from the avatar. | whoosh (on) | on | Bold |
| `token-refresh` | `RequestPanel.tsx` "Get new token" success (login automation). The app has no background token refresh | rare | A small ink enso circles the token chip and a puff of dust. | A hex ring and two sparks orbit into the chip. | tap (off) | off | Bold |
| `sign-out` | `hooks/useGuardedLogout.tsx` `logout()` (TopBar menu item, Search everywhere) | rare | Two heavy ink curtains close from the sides and dust falls. | Scan lines collapse to the centre and the screen glitches out. | whoosh (on) | on | Bold |
| `step-reorder` | `features/scenarios/components/ScenarioSuiteEditView.tsx` `handleDragEnd` and the keyboard move handler in `ScenarioStepCard.tsx` | rare | A brush arrow-swipe from the old slot to the new one and dust at the landing; the card slides over. | A blade jumps between the old and new slot, a hex ring lands; the card slides over. | swish (off) | on | Bold |
| `run-stop` | `ScenarioRunView.tsx` Stop button `cancel` | rare | A heavy horizontal ink stroke slams across the step and a 止 stamp lands. | Two red blades lock the step and a scan flicker freezes; STOP lettering. | crack (on) | on | Bold |
| `delete` | `EndpointRow.tsx` `handleDeleteConfirm()`; `FolderTreePanel.tsx` folder delete; `EndpointSelectionBar.tsx` bulk delete | often | The row is torn: a red ink X, torn paper strokes and a cloud of dust. | The row shatters into red and cyan shards that fall, with a glitch flicker. | crack (off) | on | Bold |
| `undo` | the Undo toast actions in `EndpointRow.tsx`, `EndpointSelectionBar.tsx`, `FolderTreePanel.tsx`, `ExampleManager.tsx` | rare | Strokes and dust rewind inward onto the row and an ink swipe runs right to left. | Shards converge back into place and a reversed blade scans backwards. | swish (off) | on | Bold |
| `rename` | `EndpointRow.tsx` rename commit (after `startRename()`); `ProjectNavItemRenameInput.tsx` | often | A brush underline is drawn under the name and the new text flips in. | A scan wipe crosses the name and a spark marks the commit. | tap (off) | on | Bold |
| `empty-appear` | the `EmptyState` component in `pages/WorkspacePage.tsx` on mount, and the Response panel empty state in `components/response/ResponseViewer.tsx` | often | An ink enso is drawn slowly and a little dust settles. | A faint radar ring ripples out with a scan line passing down the panel. | settle (off) | on | Bold |
| `skeleton-in` | `SendButton.tsx` pending start (not `components/ui/skeleton.tsx`, which loads everywhere) | often | Quick ink hatch strokes are drawn across the panel while it waits. | A cyan scan line sweeps down the panel twice. | none | off | Bold |
| `load-done` | `ResponseViewer.tsx` new response replacing the pending state | often | A broad pale ink wipe reveals the body top to bottom with a puff of dust. | A bright scan sweep reveals the body and sparks run along the edge. | tap (off) | on | Bold |
| `first-welcome` | new control needed: there is no welcome dialog. Fire on the first-run auto-open in `pages/WorkspacePage.tsx` (the "First-run clarity" effect) once per browser | rare | Rings of ink spread from the dialog while petals of dust drift down from the top. | A boot-up of scan lines runs top to bottom, hex rings pulse and data shards rain. | power (on) | on | Bold |
| `step-combo` | `ScenarioRunView.tsx` finished-step effect, per step that passes in a row inside one run | often | ×N is stamped in ink beside the step; from ×3 brush speed lines, from ×5 a big ink lettering shout and a ring. | ×N slams in with a HUD flash; from ×3 blade speed lines, from ×5 a glowing shout and a hex ring. | hit (on) | on | Bold |
| `step-combo-break` | `ScenarioRunView.tsx`: first failing step of a run whose combo reached ×2 | rare | A jagged ink crack runs across the failing step and the counter drops with a little dust. | A zigzag red blade cracks the failing step, the counter falls apart into shards. | crack (on) | on | Bold |
| `streak-up` | `ScenarioRunView.tsx` `finishEffect()` = `run-pass`, counted per suite | rare | A small ink flare and a few dust flecks off the badge. | A thin hex ring and two gold sparks off the badge. | hit (on) | on | Bold |
| `streak-break` | `ScenarioRunView.tsx` `finishEffect()` = `run-fail` while the streak is ≥ 1 | rare | No shame effect: the badge just fades out with one soft settling puff. | No shame effect: the badge dims out with one faint scan line. | settle (on) | on | Bold |

### 3.2 The two quality counters (exact rules)

Both reward quality, never volume (preference 20). Both live only in the Workflow run view, appear from Bold up, and each has its own switch in Tune it (default on). Neither is ever shown on, or counted from, the Send button.

**Step combo** (`step-combo`, `step-combo-break`), inside ONE Workflow run:
1. When a run starts, the counter is 0 and hidden.
2. Each step that finishes and passes (the same moment `run-charge` fires today, in `ScenarioRunView.tsx`) adds 1 and shows a badge **STEP COMBO ×N** in the run header, next to the Run controls. `step-combo` plays on the badge with `n = N` and the passing step's card as `step`.
3. Escalation by N: ×1 and ×2 small burst and a ring; from ×3 speed lines; from ×5 big lettering `×N!` and a short flash; at Anime opening from ×5 also full-frame art (no title card).
4. The first failing step of the run plays `step-combo-break` only if N ≥ 2 (a zigzag crack across that step's card, the badge drops). No screen shake at any level, on purpose: the failure is not the user's fault. The counter goes to 0.
5. A step that ends with no answer (status 0, a timeout, Stop) is not a pass and not a break: the counter simply stops.
6. When the run ends, the badge fades out after 2.5 s (pass) or 0.4 s (fail). Nothing is stored: the next run starts at 0.

**Green streak** (`streak-up`, `streak-break`), across runs of the same Workflow:
1. Counts runs of one Workflow suite in a row whose outcome is a pass (`finishEffect()` returns `run-pass`).
2. On each such run the badge **Green streak N** (a check icon, green text, `text-green-700 dark:text-green-400`) shows in the run header and `streak-up` plays: a small flare, no lettering, no screen effects at any level.
3. A failing run (`run-fail`) with the streak at 1 or more plays `streak-break`: the badge fades out over 600 ms with one soft puff (Wanderer) or one faint scan line (Duelist). No shake, no red, no sound other than the soft `settle`.
4. A stopped run or a run with a network error neither grows nor breaks the streak.
5. Kept in memory per suite id (`useUIStore`, not persisted): a reload starts at 0. It is never required for anything and never shown outside the run view.

### 3.3 Dropped

- The mascot (all four mascot effects and its idle timers): owner, quote 3.
- `combo-hit` and `combo-break` on Send: preference 20.
- `sync-conflict` is designed but **parked**: the app has no sync conflict state (ADR 038 makes the synced source layer read-only). The registry keeps the entry so the art is not lost; no caller is wired. Remove the row from Tune it until a caller exists.

## 4. Engine changes

### 4.1 Files

All under `frontend/src/lib/sakuga/`:

| File | Today | After |
| :--- | :--- | :--- |
| `index.ts` | `playEffect(el, kind)`, lazy-loads the engine | `playEffect(target, kind, opts?)`; target is an element or a `{ x, y }` point; checks level, per-effect Tune, minimum level, reduced motion; calls the sound layer first (section 4.6) |
| `setting.ts` | reads/writes `'on'`/`'off'` | reads/writes level, sound, volume, Tune JSON, with the migration in 2.1 |
| `engine.ts` | canvas, loop, 6 shapes, shake | + new shapes (4.2), level multipliers (4.3), drag, time scale, flash limiter, protected areas (section 5) |
| `kinds.ts` | the nine kinds | the **effect registry**: `EffectKind` widened to every id in 3.1, and one spec object per id (4.4). Split by area if it passes ~400 lines: `kinds.ts` (types, palettes, helpers), `effects/core.ts` (the nine), `effects/request.ts`, `effects/workspace.ts`, `effects/workflows.ts` |
| `sound.ts` | (new) | the sound engine, ported from the demo's `sound.js` (4.5) |
| `caret.ts` | (new) | `caretPoint(input)`: the viewport point of a text input's caret (copy `FX.caretPoint` from the demo's `fx.js`) |
| `useThemeEffect.ts` | theme effect hook | unchanged; a sibling `usePowerUpEffect.ts` plays `fx-power-up` when the level goes from `off` to anything |
| `LICENSE` | Sakuga VFX MIT notice | unchanged (section 8) |

The engine, registry and sound engine load only through the existing dynamic `import('./engine')` in `index.ts`, and only when the level is not `off` or Sound is on. With everything off, none of it is downloaded.

**Bundle budget.** The main chunk grows by at most 1.5 kB gzipped (`index.ts`, `setting.ts`, the store fields). The lazy chunk (engine, registry, sound) stays under 25 kB gzipped. Check with `docker compose run --rm --no-deps -T frontend-check npx vite build` and read the `engine-*.js` line.

### 4.2 New shapes

Each shape is drawn analytically from its age, like the existing ones. The demo's `fx.js` `draw()` has the exact code for each; port it.

| Shape | Wanderer | Duelist |
| :--- | :--- | :--- |
| `ring` | an ink ensō: an open brush circle (gap ≈ 40°) whose gap drifts as it grows | a hexagon that turns as it grows, with glow |
| `frame` | four hand-drawn strokes round a rect that overshoot the corners and re-wobble each held frame | a chamfered HUD frame (corners cut like the primary button), with glow |
| `brackets` | four corner marks closing in on a rect | the same, glowing (HUD lock-on) |
| `slash` | a tapered brush stroke (fat start, thin flick), slightly bent | a symmetric glowing blade with a white core line |
| `speedline` | manga ink wedges fattening outward | thin straight lines |
| `flash` | a paper-white full-frame or rect flash | an ice-white flash |
| `bar` | (not used) | glitch bars in magenta, cyan and accent, flickering every 24 ms |
| `title` | (Anime opening) a paper band with ink borders across the top third, huge ink kanji with a terracotta offset shadow, English subtitle; slides in on twos | a dark band with cyan/gold borders and scan lines, kanji with chromatic edges, letter-spaced subtitle; opens vertically |
| `letterbox` | (Anime opening freeze) black bars, 10 % of the height, top and bottom | same |

The title card and letterbox are drawn **on the canvas**, not as DOM, so no CSS file or inline style is added (Rule 6). Text uses the existing `FONT` stack.

Engine additions beside shapes:
- **Drag** on burst particles at Bold and up: position uses `(1 − e^(−drag·t)) / drag` instead of `t` (`drag` 0.003–0.0035, start speed ×1.5–1.6), so bursts fly out fast and settle.
- **Jitter** on Wanderer lettering: the anchor shifts by up to 0.8 px each held frame.
- **Time scale**: one engine-wide multiplier on `dt` (1 normally, 0.05 during a freeze frame).
- **Particle cap**: `MAX_PARTICLES` goes from 160 to 520 (the demo's peak under the full sweep was exactly the cap with no frame drops).
- **Screen shake**: the existing `shake(el)` stays for one element. A new `shakeScreen(amp, ms)` shakes the app root (`#root > div`, the workspace shell) by toggling a Tailwind `animate-[screen-shake_…]` class whose keyframes are added to `index.css` beside `card-shake` (the precedent for keyframes there). Amplitude per level from 4.3.
- **Impact frame and chromatic split**: two more Tailwind animation classes toggled on the app root, keyframes in `index.css`: `impact-invert` (one inversion, held 80 ms, then back: one flash) and `chroma-split` (red and cyan `drop-shadow` offsets for 240 ms, Duelist only). Both pass through the flash limiter (section 5).
- **DOM pops** used by many effects (pop-in, pop-out, squash, rise) are Tailwind animation classes with keyframes in `index.css`, toggled the same way `shake()` toggles `card-shake` today: add the class, remove it on `animationend` or after its duration. Never `element.style`, never `element.animate()` with inline styles.

### 4.3 Level multipliers

From the demo's `fx.js` `LEVELS`. Subtle is the identity, so the shipped nine stay byte-for-byte the same.

| Level | count | size | life | speed | shake amplitude (px) | lettering size (px) | adds |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Subtle | 1 | 1 | 1 | 1 | 4 | 20 | nothing |
| Bold | 1.8 | 1.4 | 1.7 | 1.25 | 6 | 28 | rings, frames, brackets, drag, new effects |
| Go crazy | 3 | 1.9 | 2.1 | 1.5 | 12 | 46 | speed lines, flashes, screen shake on failures, lettering, ink splash (W), chromatic split (D), impact frame |
| Anime opening | 3.6 | 2.3 | 2.4 | 1.7 | 16 | 64 | title cards, freeze frames, full-frame art (rare moments only) |

The Tune strength `s` (0–1.5) scales on top: count × s, size × (0.6 + 0.4 s), life × (0.7 + 0.3 s), shake × s, lettering × (0.6 + 0.4 s). Strength 0 means off.

Which extras each effect gets per level is the `c.boost({...})` call at the end of its demo entry: `ring: 1` means "from Bold", `speed: 2` "from Go crazy", `art: 1` / `title` / `freeze` act only at Anime opening. Port those calls as data (4.4).

### 4.4 The registry shape

```ts
type Level = 'subtle' | 'bold' | 'crazy' | 'anime'
type Frequency = 'constant' | 'often' | 'rare'

interface EffectOptions {
  from?: Element | null // tab-switch, subtab-switch, search-move, step-reorder: where the motion starts
  n?: number            // step-combo, streak-up: the counter value
  status?: number       // response-slam: picks colour, weight and sound
  colour?: string       // method-change, env-switch: the colour to flash
  name?: string         // method-change, env-switch: the lettering at Go crazy
  prod?: boolean        // env-switch: production gets the heavy red version
  step?: Element | null // step-combo(-break): the step card
  dir?: 'up' | 'down'   // readiness-change
  open?: boolean        // folder-toggle, menu-toggle
  first?: boolean       // sign-in: the title card only on the first sign-in of the session
}

interface EffectSpec {
  id: EffectKind
  minLevel: 'subtle' | 'bold'
  frequency: Frequency
  effectDefault: boolean          // ticked in Tune it before the user changes anything
  sound: SoundRecipe | ((opts: EffectOptions) => SoundRecipe) | null
  soundDefault: boolean
  minGap?: number                 // visual rate limit in ms (never applies to sound)
  shakeTarget?: boolean           // shake the target element (send-fail, run-fail today)
  boost: BoostSpec                // the per-level extras, as data: { ring?: Level, frame?: Level, speed?: Level, ... }
  wanderer: (c: SpawnContext) => void
  duelist: (c: SpawnContext) => void
  pop?: 'pop-in' | 'pop-out' | 'squash' | 'rise' | 'drop' | 'fade' // one DOM class on the target
}

export const EFFECTS: Record<EffectKind, EffectSpec> = { ... }
```

`SpawnContext` carries what the demo's `makeContext` carries: world, level numbers, the target rect, palette tokens, and the helper makers (`stroke`, `shard`, `spark`, `puff`, `ring`, `frame`, `brackets`, `slash`, `speed`, `flash`, `glitch`, `scribble`, `letter`, `bits`, `splash`, `fall`). Palettes keep reading the theme tokens as `kinds.ts` does today (no new token, no hard-coded colour except the method and status colours from `docs/rules/postman-ui.md`).

This is a plain data table keyed by id, not a plugin system: there is no `register()` call, no runtime extension point (CLAUDE.md Rule 9). Slice b1's "no kind registry" rule was set for nine kinds; with 65 the table is the minimal shape.

### 4.5 The sound engine

Move the demo's `docs/prototypes/sakuga-fx-demo/sound.js` to `frontend/src/lib/sakuga/sound.ts`, typed, with these rules kept exactly:

- **WebAudio only.** No files, no network. One `AudioContext`, created lazily; a master gain (volume × 0.5) into a `DynamicsCompressor` (threshold −20, ratio 8, attack 2 ms, release 150 ms). One shared 1 s white-noise buffer.
- **Autoplay unlock.** Browsers start the context suspended until a user gesture. Create or resume it on the first `pointerdown` or `keydown` after Sound is on (the Sound switch click itself counts). Before that, `play()` returns `false` silently.
- **The choke (preference 21).** Each effect id owns at most one voice (a gain node and its sources). A new start of the same id: ramp the old voice's gain linearly to 0 over **6 ms**, call `stop()` on its sources at +8 ms (in `try/catch`), disconnect it 60 ms later, then start the new voice at once. There is no throttle, cooldown or "still playing" guard anywhere. Different ids overlap freely.
- **No pitched beeps** except the typing tick. Every other recipe is filtered noise.

| Recipe | Length | Wanderer | Duelist |
| :--- | :--- | :--- | :--- |
| `type` | 8 ms | triangle 800 Hz tick, peak 0.04 (the haptic tick the owner likes) | square 1600 Hz tick, peak 0.04 |
| `tap` | 6–30 ms | paper tap: bandpass noise 2600 Hz | dry click: highpass noise 6 kHz + glassy bandpass 7.2 kHz tail |
| `swish` | 65–110 ms | brush swish: bandpass sweep 900→2800 Hz | digital zip: bandpass sweep 2.4→9 kHz, Q 5 + click |
| `thock` | 22–40 ms | woody thock: lowpass 900 + bandpass 260 Hz noise | dry HUD thunk: bandpass 1.4 kHz + click |
| `hit` | ~100 ms | thock + brush flick tail | thunk + glass tick tail |
| `crack` | ~90 ms | low thump + five paper-tear crackles | low thump + five gated glitch bursts |
| `whoosh` | 220–280 ms | lowpass sweep 400→3600 Hz | bandpass sweep 700→7500 Hz + click |
| `impact` | ~300 ms | deep thump + falling sweep + four brush shimmers | deep thump + falling sweep + four glass ticks |
| `impactFail` | ~220 ms | deeper thump + `crack` | same |
| `power` | ~700 ms | rising noise sweep 250→6500 Hz into `impact` | same, narrower (Q 5) |
| `theme` | ~350 ms | `whoosh` + three shimmers | same, glassier |
| `settle` | 200 ms | soft falling lowpass noise | same |
| `stamp` | 90 ms | heavy low thump + `thock` | same |

- **Gain.** Typing (`type-key`, `search-key`) and the tree hover tick play at gain 1 at every level (their loudness is fixed). Others: 0.8 (Subtle), 1, 1.1, 1.2 (Anime opening). `step-combo` grows with N: min(1.5, 0.8 + 0.12 N).
- **Test hook.** `sound.ts` exports `soundStartCount()` (the demo's `window.__soundStarts`), incremented after each voice really starts. Tests use it; nothing else reads it.

### 4.6 `playEffect` order of checks

1. Level is `off` and Sound is off: return (and `stopEffects()` as today).
2. The effect's `minLevel` is above the current level: return (no visual, no sound).
3. **Sound**: if Sound is on and this effect's sound is on (Tune, else `soundDefault`), start it now. No rate limit applies to sound.
4. Reduced motion: return (visuals only stop here).
5. Level is `off` (only Sound on): return.
6. The effect is off in Tune or its strength is 0: return.
7. `minGap`: if the same id played less than `minGap` ms ago, return (visual only).
8. Target not connected: return. Otherwise load the engine (already loaded after the first time) and spawn.

`opts.force` (the Tune panel preview) skips steps 2, 6 and 7.

## 5. Accessibility and safety

- **Reduced motion.** `prefers-reduced-motion: reduce` stops every visual: particles, DOM pops, screen shake, impact frame, chromatic split, title cards, freeze frames. The level picker is disabled with today's explanation text ("Unavailable: your device is set to reduce motion."). Sound follows its own switch (decision 2).
- **Flashing (WCAG 2.3.1, three flashes).** The engine keeps a flash budget: at most **3 flash events in any rolling 1000 ms**, counted across all effects. A flash event is a `flash` shape whose area is over 25 % of the viewport, an `impact-invert`, a `chroma-split`, or a title card appearing. A flash over budget is skipped (the rest of the effect still plays). The impact frame is one inversion held 80 ms (the demo used two; one is enough and halves the count), and at most one impact per 1200 ms. Saturated red: `chroma-split` offsets stay ≤ 6 px, so the red area stays far below the "large red flash" area.
- **Screen shake** never plays under reduced motion, never at Subtle, and never on `step-combo-break` or `streak-break`.
- **Protected areas.** Nothing opaque covers an open dialog (`[role="dialog"]`) or the response body for more than one frame:
  - Particles whose position falls inside a protected rect draw at alpha ≤ 0.5 (today's dust rule, extended to every shape).
  - Full-frame flashes last ≤ 150 ms and are translucent.
  - Title cards are skipped while a dialog is open and are drawn in the top third of the window, never over the response panel; they do not dim the page.
  - The freeze frame's letterbox bars cover only the top bar and footer strips.
- **Focus and input.** No effect calls `focus()`, adds a `tabindex`, or adds an element to the accessibility tree. The canvas is `aria-hidden` and `pointer-events-none`. Effects never `preventDefault()` an event. Badges added by section 3.2 (step combo, green streak) are text with `aria-live="polite"` so their numbers are announced once; nothing else is announced.
- **Tests stay quiet.** The level defaults to `off`; `resetUIStore()` clears the four keys; jsdom has no `AudioContext` and no 2D canvas context, and both engines already return early without them. A test that wants an effect sets the level itself and undoes it (frontend/CLAUDE.md "Test files share one jsdom per worker").
- **Performance.** One `requestAnimationFrame` loop, idle when no particle is alive; the particle cap is 520.

## 6. Slices

Order matters: slice 1 is the base. Slices 3–10 can follow in any order once slice 2 is in; the list is the recommended order (most-seen first). Every slice ends with the repo's normal loop (`feature-development` skill): `scripts/verify.sh --fix`, reviewer, product-owner review, docs, one commit. Sizes follow owner preference 30 (about 6 to 8 code files for M).

Test commands: one file with `docker compose run --rm --no-deps -T frontend-check npx vitest run <file>`; typecheck with `npx tsc -b --force` in the same container.

How to test trigger wiring (all slices 4–10): mock the module, `vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))`, do the user action with Testing Library, and assert `expect(playEffect).toHaveBeenCalledWith(expect.anything(), '<id>', ...)`. A file that calls `vi.mock` runs in its own isolated project automatically (frontend/CLAUDE.md), so this is safe. Do not assert particle counts in trigger tests; the registry tests own those.

### Slice 1 — Settings model, engine and sound engine (M)
- **Files:** `lib/sakuga/setting.ts`, `lib/store.ts` (fields, setters, `resetUIStore`), `lib/sakuga/index.ts`, `lib/sakuga/engine.ts`, `lib/sakuga/kinds.ts` (registry types, the nine moved into it unchanged, the `boost` data), `lib/sakuga/sound.ts` (new), `lib/sakuga/caret.ts` (new), `index.css` (the new keyframes: screen-shake, impact-invert, chroma-split, pop-in, pop-out, squash, rise, drop, fade). Update the existing callers of `animeEffects` only as far as needed to compile (the TopBar switch sets `subtle`/`off`).
- **Lights up:** nothing new for users. The existing switch now means `subtle`; the nine effects look exactly as today.
- **Done when:**
  - `setting.test.ts`: `'on'` reads `subtle`, `'off'` and garbage read `off`, a throwing `localStorage` reads `off`, round trip of level, sound, volume and Tune JSON.
  - `kinds.test.ts` and `engine.test.ts` pass **unchanged** (Subtle is the identity).
  - New `engine.test.ts` cases: each new shape draws without throwing at age 0, mid-life and end; the cap of 520; the flash budget skips a 4th flash inside 1000 ms; time scale 0.05 slows ages.
  - `sound.test.ts` with a fake `AudioContext` (`vi.stubGlobal`, undone in `afterEach`): 20 plays of `tree-hover` within 400 ms give `soundStartCount()` +20 and the previous voice's gain gets `linearRampToValueAtTime(0, t + 0.006)` each time; an unknown id plays nothing; no `AudioContext` means `play()` returns `false`.
  - `index.test.ts`: the order of checks in 4.6 (one case per step, including "sound plays under reduced motion, visual does not" and "a new effect plays nothing at Subtle").
- **Traps:** jsdom has no canvas 2D context (the engine already returns early: keep that); `isolate: false` means every `vi.stubGlobal` must be undone; the store persists within a file, so `resetUIStore()` in each `beforeEach`.

### Slice 2 — Level picker, Sound switch, power-up (M)
- **Files:** `components/workspace/TopBar.tsx` (radio group of five levels + Sound switch in the account menu), `components/AnimeEffectsToggle.tsx` (Off ↔ last level), `components/workspace/CommandPalette.tsx` ("Anime effects: next level", "Toggle anime sound"), `lib/sakuga/usePowerUpEffect.ts` (new), `pages/ProfilePage.tsx` (the Anime effects section with picker, Sound switch and volume, without Tune yet).
- **Lights up:** `fx-power-up`; the levels Bold, Go crazy and Anime opening for the shipped nine (section 4.3 multipliers and their `boost` data, including the Anime opening title cards on `run-pass` 勝利 VICTORY, `run-fail` 敗北 DEFEAT, `theme` 新世界 A NEW WORLD, `fx-power-up` 覚醒 AWAKENING, and the freeze frames on `run-pass` 520 ms and `run-fail` 600 ms).
- **Done when:** `TopBar.animeEffects.test.tsx` and `CommandPalette.animeEffects.test.tsx` updated: picking each level stores it; reduced motion disables the picker and keeps the Sound switch; the next-level command cycles all five; `fx-power-up` is asked for when the level leaves `off`. One release-gate e2e (`e2e/release-gate/anime-effects.spec.ts`): set Bold, reload, the level is still Bold, press Send, the canvas element exists and is `pointer-events: none`. This is the one thing jsdom cannot prove.
- **Traps:** the account menu items are Base UI `DropdownMenu` items; radio items need `role="menuitemradio"` and `aria-checked`. Playwright clicks on Base UI `Select` are flaky (CLAUDE.md §9); use menu items and buttons in the e2e.

### Slice 3 — Tune it panel (M)
- **Files:** `components/AnimeEffectsTunePanel.tsx` (new), `pages/ProfilePage.tsx` (mount it in the Anime effects section), `lib/sakuga/setting.ts` (export builder), `lib/store.ts` (Tune setters).
- **Lights up:** per-effect on/off and strength, per-sound on/off with Play (audition with `force`), All on / All off / Defaults, step combo and green streak switches, Reset, Export settings (download `postboy-sakuga-settings.json`, shape as the demo's `settingsJson()`).
- **Done when:** `AnimeEffectsTunePanel.test.tsx`: rows grouped by frequency with the counts from section 3; unticking an effect stores `false` and `playEffect` for that id then spawns nothing; strength 0 equals off; a sound checkbox stores its choice; Play calls the sound layer with that id; Reset restores defaults; the export contains `effects`, `sound.sounds`, `stepCombo`, `greenStreak`.
- **Traps:** the `Checkbox` `id` lands on the hidden native input (frontend/CLAUDE.md): label rows with `aria-labelledby`; range inputs need an `aria-label` per row; keep the list virtual-free (65 rows is fine) but put it in a collapsible section so the Profile page stays short.

### Slice 4 — Send, response and loading (M)
- **Files:** `components/request/SendButton.tsx`, `components/response/ResponseViewer.tsx`, `components/response/ConnectionFailure.tsx`, `components/response/ResponseBodyView.tsx`, `lib/sakuga/effects/request.ts`.
- **Lights up:** `send-hover`, `send-press`, `skeleton-in`, `load-done`, `response-slam` (by status), `response-glitch`, `subtab-switch` on the response view tabs, `scroll-bump` on the response body.
- **Done when:** trigger tests per effect with the kind asserted; `response-slam` receives `status`; a 401, 404, 500 and status 0 each pick the right kind; send-ok/send-fail tests stay green.
- **Traps:** `dispatch()` never throws and the single-request view stores a status-0 failure as `tabs[tabId].status === 'error'` (frontend/CLAUDE.md "Dispatch"): fire `response-glitch` from `ConnectionFailure` mount, not from a status check. Fire `response-slam` once per response, keyed by the response's identity, not on every render.

### Slice 5 — Tabs and Search everywhere (M)
- **Files:** `components/workspace/TabBar.tsx`, `components/workspace/CommandPalette.tsx`, `lib/sakuga/effects/workspace.ts`.
- **Lights up:** `tab-switch` (with `from` = the old tab), `tab-open`, `tab-close`, `search-open`, `search-key`, `search-results` (first open only), `search-move`, `search-choose`.
- **Done when:** trigger tests for each; `tab-close` fires before `closeTab` runs (the element still exists); `search-results` fires once per open, not per keystroke; arrow keys fire `search-move` with `from`.
- **Traps:** `TabBar` has six tab item kinds (endpoint, example, history, project, …), all calling `onActivate`: wire the effect once where `onActivate` is defined, not in each item. Enter/Space on the close button stops propagation on purpose; do not undo that.

### Slice 6 — Sidebar tree (M)
- **Files:** `features/endpoints/components/EndpointRow.tsx`, `features/folders/components/FolderRow.tsx`, `features/folders/components/FolderTreePanel.tsx`, `features/endpoints/components/EndpointSelectionBar.tsx`, `features/projects/components/ProjectNavItemRenameInput.tsx`, `lib/sakuga/effects/workspace.ts`.
- **Lights up:** `folder-toggle`, `endpoint-select`, `tree-hover` (with the haptic tick sound, on by default), `delete`, `undo`, `rename`, `row-pickup` and `row-drop` for tree drag, `scroll-bump` on the tree.
- **Done when:** trigger tests; 20 `pointerenter` events on different rows within 400 ms ask for 20 `tree-hover` plays (the visual `minGap` 140 ms does not stop the sound: assert via the sound layer mock); `delete` fires before the row unmounts; each Undo toast action fires `undo`.
- **Traps:** `DndContext` adds an always-present `role="status"` (frontend/CLAUDE.md): scope status queries. Keep particles and pop classes off the `DragOverlay` (its measured box is the collision rect). The tree's roving tabindex must not change.

### Slice 7 — Typing, focus and variables (M)
- **Files:** `features/request/components/VariableInput.tsx`, `components/ui/input.tsx`, `features/request/components/URLBar.tsx`, `lib/clipboard.ts` (optional `anchor` argument) and its callers `URLBar.tsx`, `RequestPanel.tsx`, `ScratchpadPanel.tsx`, `CurlPreviewPanel.tsx`, `features/projects/components/tabs/MembersTab.tsx`.
- **Lights up:** `type-key`, `type-enter`, `focus-ignite`, `var-resolve`, `var-missing`, `copy-pop`. Typed glyphs float off the caret at Bold and up (`type-key` with the typed character).
- **Done when:** trigger tests; `type-key` receives a point, not an element; `var-missing` fires only when a name is newly unresolved (not on every keystroke while it stays unresolved); the typing sound is on by default and its loudness does not change with the level.
- **Traps:** `VariableInput` in `chips` mode hides the real input at `opacity-0` while unfocused, and its input is `role="combobox"` (frontend/CLAUDE.md): compute the caret only while focused, query with `getByRole('combobox')`. Never call `preventDefault` in these handlers (suggestions and shortcuts depend on the events).

### Slice 8 — Request editors and controls (M)
- **Files:** `features/request/components/MethodSelector.tsx`, `features/request/components/RequestPanel.tsx` (`showSubTab`, "Get new token"), `features/request/components/ParamsEditor.tsx`, `features/request/components/HeadersEditor.tsx`, `features/request/components/FormBodyEditor.tsx`, `features/fields/components/FieldRow.tsx` and `NewFieldRow.tsx` (untick only).
- **Lights up:** `method-change` (method colour), `subtab-switch` (Params/Headers/Body/Auth), `row-add`, `row-remove`, `tick` and `untick` on every row checkbox, `token-refresh` on a successful "Get new token".
- **Done when:** trigger tests; `method-change` receives the method colour from `docs/rules/postman-ui.md`; `row-add` targets the new row (next frame); `tick` still fires only when checked and `untick` only when unchecked.
- **Traps:** anchor tick effects on the visible checkbox span, not the hidden native input (frontend/CLAUDE.md "Checkbox id"). Form First (CLAUDE.md Rule 14): no effect may switch a body mode.

### Slice 9 — Chrome: menus, dialogs, environment, account, import, empty, welcome, sync (M)
- **Files:** `components/workspace/TopBar.tsx` (`menu-toggle`, `env-switch`), `components/ui/dialog.tsx` (`dialog-open`, `dialog-close` once for every dialog), `pages/LoginPage.tsx` (`sign-in`), `hooks/useGuardedLogout.tsx` (`sign-out`), `features/request/components/ImportEntrypointDialog.tsx` (`file-drop`), `components/workspace/ImportPreviewDialog.tsx` and `OpenApiImportDialog.tsx` (`import-done`), `pages/WorkspacePage.tsx` `EmptyState` and `ResponseViewer.tsx` (`empty-appear`), `pages/WorkspacePage.tsx` (`first-welcome` on the first-run auto-open, once per browser), `features/endpoints/components/EndpointPanel.tsx` (`sync-push` detector), `features/projects/components/tabs/IntegrationReadiness.tsx` (`readiness-change`).
- **Size note:** this is ~11 files but each change is one line or one small effect; if the reviewer counts it as L, split it into 9a (TopBar, dialog, login, logout) and 9b (import, empty, welcome, sync, readiness).
- **Done when:** trigger tests; `env-switch` passes `prod: true` for a production-like environment (`isProductionLikeEnvironment`); `dialog-open` fires once per open for any `DialogContent`; `sign-in` passes `first: true` only for the first sign-in of the browser session; `sync-push` fires only for synced endpoints the client had not seen before, never on the first load.
- **Traps:** `autoFocus` and `initialFocus` in dialogs (frontend/CLAUDE.md): the dialog effect must not touch focus; play it from an effect after mount. The login page already runs its own stage motion (`stageRef.enter()`): play `sign-in` after it, not over it.

### Slice 10 — Workflows: run, stop, reorder, step combo, green streak (M)
- **Files:** `features/scenarios/components/ScenarioRunView.tsx`, `features/scenarios/components/ScenarioSuiteEditView.tsx`, `features/scenarios/components/ScenarioStepCard.tsx`, `lib/store.ts` (green streak per suite, memory only), `lib/sakuga/effects/workflows.ts`.
- **Lights up:** `run-start`, `run-stop`, `step-reorder` (drag and keyboard), `row-pickup` / `row-drop` for step drag, `step-combo`, `step-combo-break`, `streak-up`, `streak-break`, and the two badges.
- **Done when:** a run of five passing steps asks for `step-combo` with n = 1…5; a run failing at step 4 asks for `step-combo-break` once with the step-4 card; a stopped run asks for neither and leaves the streak unchanged; two passing runs then a failing run give streak 1, 2, then `streak-break`; with Step combo or Green streak off in Tune, the badges never render and their effects are never asked for; nothing in this slice reads Send results.
- **Traps:** the finished-step counter counts a step only when every thread finished (`finishedStepCount`): reuse it, do not count threads. `DndContext` `role="status"` again.

### Slice 11 — Live walk, docs (S)
- **Files:** `DESIGN.md` ("Anime effects": levels, the 700 ms ceiling above Subtle, the flash budget, protected areas, sound), `README.md` and `docs/handbook/` pages that mention the Anime effects switch (Rule 11).
- **Done when:** a Playwright walk of the live app in Wanderer and Duelist at Bold and Anime opening fires every wired effect once (use the catalogue as the checklist) with zero console errors; one screenshot per area in each theme; reduced motion (emulated) shows no canvas activity; the owner gets the walk summary. Fix anything the walk finds before closing.

**Walk handover (not done yet).** Slice 11 was dispatched to a lane, where the Playwright browser may not run and the dev server only serves the main checkout. Run the walk from the main checkout:

1. Walk Wanderer and Duelist at Bold and Anime opening. The checklist is the section 3 catalogue, slices 1 to 10 (9a and 9b included), checked against `frontend/src/lib/sakuga/registry.ts`. `sync-conflict` is parked: do not wire or walk it.
2. First tick the constant visuals in Tune it: typing, search typing, focus, highlight move, tree hover, Send hover, skeleton, scroll bump, token refresh.
3. Leave more than 1.2 s between actions (flash and impact limits). Title cards are skipped while a dialog is open. Do `sign-in` first; it and `first-welcome` need fresh browser storage.
4. `sync-push` needs a synced endpoint that arrives after the first load. The step combo and green streak breaks need a failing Workflow run. Base UI `Select` clicks are unreliable under Playwright (`CLAUDE.md` section 9).
5. Take one screenshot per area in each theme, expect zero console errors, and check that emulated reduced motion shows no canvas activity.
6. Write the summary to `docs/audits/<walk date>-sakuga-fx-2-walk/report.md` with the screenshots beside it, listing each effect as fired, failed or not reached.
7. Fix what the walk finds with a regression test that asserts the effect id and arguments (`vi.mock('@/lib/sakuga')`).
8. The slice 2 release-gate spec `e2e/release-gate/anime-effects.spec.ts` was left for the same run.

## 7. Open decisions for the owner

1. **Default level for everyone.** The owner hinted on 2026-11-26: *"I might make those the default with anime effects off"*. Options: keep **Off** for everyone (preference 31: an experiment ships off until the owner says so), or make **Subtle** the default. *Recommendation:* ship with Off, then flip to Subtle after a week of user feedback; it is a one-line change in `setting.ts`.
2. **Sound under reduced motion.** Reduced motion is about movement, not sound. *Recommendation:* sounds still play when the user turned Sound on; visuals stay off.
3. **Constant visuals off by default in Tune** (typing, search typing, focus, highlight move, tree hover, Send hover, skeleton, scroll bump, token refresh). *Recommendation:* yes, off; their sounds (typing, tree hover tick) stay on. The owner can tick them on in one click.
4. **Sync conflict.** The app has no conflict state. *Recommendation:* keep it parked (registry only, no Tune row) until a conflict state exists.
5. **First-time welcome.** There is no welcome dialog. *Recommendation:* play `first-welcome` on the existing first-run auto-open, once per browser; building a real welcome dialog is a separate backlog item.
6. **Green streak memory.** *Recommendation:* per suite, in memory only (a reload resets it), so it never becomes something to protect.
7. **Title card language.** *Recommendation:* Japanese title with an English subtitle, as in the demo (勝利 VICTORY, 敗北 DEFEAT, 新世界 A NEW WORLD, 覚醒 AWAKENING, 開幕 EPISODE 1, 完了 IMPORT COMPLETE, ようこそ WELCOME TO POSTBOY).

## 8. Credits and licence

Postboy's anime effects are adapted from **Sakuga VFX** by finktheartist (https://github.com/finktheartist/sakuga-vfx), MIT licensed. `frontend/src/lib/sakuga/LICENSE` keeps the full MIT notice unchanged, and every new file under `frontend/src/lib/sakuga/` (including `sound.ts`, `caret.ts` and the `effects/` files) starts with the same two-line header the existing files carry:

```ts
/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */
```

The sound recipes were first drafted by a free model (through `offload`) for the demo and then rewritten in round three; they carry no third-party licence.
