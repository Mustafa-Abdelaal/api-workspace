# Auth & Accounts — User Guide

How to get into Postboy, the two different ways to log in, and what your profile lets you do.

> Prefer pictures? [Getting Started — A Visual Walkthrough](visual-guide-getting-started.md) covers signing in, registering, and the invited-user flow with actual screenshots.

---

## Registration

Postboy is **invite-only by default** — self-registration is usually switched off. If it's off, you won't see a "Register" link on the login screen at all; instead, a project Owner adds you as a member (see the [Members section of the Project Settings guide](project-management.md#5-members--roles), which also creates your account for you), or a site admin creates your account directly under **Admin → Users**.

If self-registration happens to be turned on for your install, click **Register** from the login screen and fill in your name, email, and a password (at least 8 characters, typed twice to confirm). You're logged in immediately — there's no "check your email to verify" step.

---

## Two ways to log in

The login screen normally asks for your **email and password**. But there's a second option: logging in with a **raw access token** instead.

| Method | What you provide |
|---|---|
| **Email + password** | The usual — your account email and password. |
| **Access token** | A personal access token string, pasted directly into a token field, with no password needed at all. |

The access-token method is mainly a convenience for development and testing — for example, a teammate or a script hands you a token string directly and you paste it in to log in as that account, without ever needing to know (or reset) its password. If you're a regular user, you'll almost always use email + password; the token option exists for people who specifically have a token in hand. The Token tab's helper says where one comes from: **From Profile → Access Token.** It isn't the API bearer token you send in an `Authorization` header (the kind shaped like `id|…`): paste one of those and the error says so and points you back to Profile → Access Token.

The sign-in screen reacts as you go: the disc at the top pulses while Postboy checks your details, the card shakes and the disc dims for a moment when a sign-in fails (the message saying why stays on the card), and when it succeeds the disc opens like an eyelid and its light fills the screen before the workspace fades in. Clicking the disc switches between the light and dark themes, with a circle in the new sky's colour growing out of the disc and fading into the new scene (the light one takes the desert sky's colour for the current time of day). If your system is set to reduce motion, none of this moves: the screen just fades onto the workspace and the theme switches at once.

The scenery behind the card is full of small things to spot. In the light theme's desert: a windmill, a rider carrying the mail along the ridge, a telegraph line with a request running down the wire, cacti that flower by day, a signpost, a campfire that is lit at night, circling vultures and a dust devil now and then. In the dark theme's space: a ringed planet, a black hole, a drifting space station, floating duel cards, a passing space whale, ships leaving the warp tunnel, asteroids and a request log in the corner. The scene shifts slightly as you move the mouse, and in the desert the sand blows away from your pointer. With reduced motion everything stands still, and the travellers (the rider, the dust devil, the whale, the ships) stay away.

Now and then a tumbleweed rolls across the desert to a western whistle (your browser plays sound only after you have clicked the page once). For a quiet sign-in screen, use the dark theme; with reduced motion no tumbleweed rolls by on its own. Developers can summon more from the browser console with `postboyTumbleweed()`, as many as they like.

The dark (Duelist) sign-in screen also hides a Rinne Sharingan on a big red moon. Four things wake it: click Itachi's crow on the bottom-left bracket (the crow flies into the portal, and its eye stays lit while the Sharingan is on); click three faint red stars (each adds a circling red mark, the third wakes it); hold the portal for about 1.3 seconds (a ring fills; a short click still switches the theme); or type "naruto" while no field has focus. The same trigger turns it off again, and so does switching to the light theme. While it is on, the whole screen turns red. Pressing **Sign in** pulses the eye at once and it blinks once (two dark lids close over it from the top and bottom, meet in the middle and open again within the same moment); the pulse and the blink both finish even when a wrong password comes back quickly, and pressing again starts them again; when sign-in works, the screen dives through the pupil into black and then fades onto the workspace, and with a wrong password the eye stays on and the card shakes. Developers can toggle it from the browser console with `postboyEye()`, and turn it off with `postboyEye.clear()` (both do nothing in the light theme). With reduced motion the eye does not turn, grow, pulse or blink and there is no dive: the triggers still switch it on and off, and success is the plain fade.

Either way, logging in gives your browser/desktop app a fresh session that stays valid for a long time (about a year by default) — you won't be asked to log in again every day. If a session does end (its token was regenerated or revoked, or it expired), the next thing you do that reaches the server, on any screen, takes you back to the login screen with a **"Your session expired. Sign in again."** notice, so it's clear why.

### Login with iSupply

If your server has it switched on (it is off by default), the sign-in screen has a **Login with iSupply** button under the forms. It opens iSupply's own sign-in, in a popup on the web or a separate window in the desktop app. While it waits, the button reads **Waiting for iSupply…**; on the web, **Cancel iSupply sign-in** stops it.

- **First time, no Postboy account:** one is created for you and you're let straight in. It isn't an admin account, it has no password, and it joins the default team and the official Postboy API project.
- **You already have an account with the same email** (capital letters don't matter): it is linked, and your projects stay as they are. If you were invited and had never signed in, the temporary password stops working.
- **Refused:** Postboy won't link an email that already belongs to another iSupply user, or one that differs from an account's only by an accent. The message asks you to contact your admin.

While Login with iSupply is on, a linked account signs in only that way. Its password and access token are refused with **"This account signs in with iSupply. Use Login with iSupply."** Switching Login with iSupply off brings both back.

**Postboy keeps checking your access.** About once an hour, on the next thing you do, Postboy asks iSupply whether your session is still good. If it isn't, you're signed out and the sign-in screen says why:

| Notice | What happened | Your personal sync codes | What to do |
|:--|:--|:--|:--|
| **Signed out: iSupply access ended** | iSupply refused the check. | Deleted, in every project. | Sign in with iSupply again. If that is refused, ask your IAM admin about your Postboy access. |
| **Signed out: iSupply session expired** | The session went unused for 30 days or more. | Kept. | Sign in again. |
| **Signed out: iSupply unreachable** | iSupply didn't answer for 15 minutes past the check. Until then you stay signed in. | Kept. | Sign in again in a few minutes. |

**With personal sync codes, Postboy also checks once a day** while you aren't using it. That keeps the session it checks alive, so it doesn't expire after 30 unused days (your other idle devices still can). The daily check never signs you out just because iSupply didn't answer. If it does end your session, you don't get one of the notices above: your next visit shows **"Your session expired. Sign in again."**, and if iSupply refused, your personal sync codes are already deleted. If you have no signed-in session left (for example, you logged out), there is nothing to check and your codes are kept.

---

After 10 sign-in tries in a minute for one email, the form says **Too many tries. Wait 1 min.** Wait a minute and try again.

---

## Your Profile

Click your email in the top-right corner of the workspace header to open your **Profile**. Its header carries the same avatar account menu as the workspace (theme, Anime effects, Keyboard shortcuts and Log out are all in it; the menu's Profile item is marked as the page you are on), so you're not stuck without them just because you've navigated away from the main workspace. From here you can:

- **Update your display name.**
- **Change your password** — you'll need to type your current password plus a new one (twice, to confirm). An account with no password (see [Login with iSupply](#login-with-isupply)) doesn't have this section.
- **View your access token** — the Access Token section shows the exact string used by the raw-token login method described above (click the eye icon to reveal it, or the copy icon to copy it without revealing it). It stays valid — including across logging out — until you regenerate it.
- **Regenerate your API token** — invalidates every session you currently have logged in anywhere (all devices, all browser tabs) and issues you one brand-new token. Use this if you think a token of yours may have leaked, or just want a clean slate.

If you signed in with **Login with iSupply**, there is no Access Token section. A **Devices** section with **Sign out other devices** takes its place: it signs you out everywhere else and keeps this session.

---

## Logging out

The account menu also has **What's new**, a dated list of shipped features with a **Show me** on each; a dot on your avatar marks a list you haven't opened in this browser.

**Log out** is in the account menu at the right end of the workspace's top bar (the avatar with your initial; its tooltip and the menu's first line are your email, and the menu also holds Profile, Refresh all data, Toggle theme, Anime effects, Anime sound, Preview tabs, Keyboard shortcuts and Coming from Postman), and the **Profile**, **Admin Users** and **Admin Projects** pages show the same menu in their headers — so you're never stuck needing to navigate back to the workspace just to sign out. It only ends *this* session. **Anime effects** is a group of five levels in that menu (**Off**, **Subtle**, **Bold**, **Go crazy** and **Anime opening**), off by default, with a separate **Anime sound** switch under it (soft sounds, off by default, which also play when your device is set to reduce motion). The same level picker, a Sound checkbox and a Volume slider sit in the **Anime effects** section of your Profile, and Search everywhere has **Anime effects: next level** and **Toggle anime sound**. Below them, **Tune it** (collapsed until you open it) lists every effect and every sound in three groups by how often they play (Constant, Often, Rare): type in **Filter** to narrow both lists by name, tick or untick each one, drag an effect's strength from 0 to 150 % (0 turns it off), press an effect's play button to see it on its row (at your level, or at the level it starts from when yours is lower or Off; it does nothing when your device is set to reduce motion), press **Play** on a sound to hear it even while Sound is off, read a **Bold+** marker on an effect that only plays from Bold up while you are on a lower level and **Sound off** beside Sounds while Sound is off (your picks are kept), use **All on**, **All off** and **Defaults** for the sounds (only the ones the filter shows, while you have typed one), **Reset** to put everything back (an Undo toast brings your choices back), and **Export settings** to download `postboy-sakuga-settings.json`. Your choices are kept in this browser. **Step combo** and **Green streak** switches are there too, for the two counters a Workflow run shows beside **Run** from Bold up (see [Workflows](scenario-suite.md)). A Workflow's Run, Stop, step pick-up, drop and reorder play effects and sounds as well. Subtle plays a short hit effect on Send, Save and Workflow runs, a small landing effect when a toast appears (not on the sign-in pages), a short tick when you tick **Required** or **Nullable** on a field (unticking plays a reverse one from Bold up) and a theme effect in the new theme's colours when you switch the theme (from the menu, Search everywhere, or `Alt+Shift+D`). Bold, Go crazy and Anime opening make those effects bigger and add rings, frames, speed lines, flashes and, on failures, a screen shake. From Bold up, pressing Send squashes it, a finished response wipes down its panel and its status line lands by status (2xx, 3xx, 4xx, 5xx; a 4xx or 5xx also shakes the panel), a Send that gets no answer plays a static over the response panel, and switching the response's Body, Headers, Cookies or Validation tab swipes. Switching, opening and closing a tab, and opening Search everywhere, its first list and picking a result, play short effects (typing clicks with Sound on; its sparks and the arrow-key moves are off until you tick them in Tune it on your Profile). In the sidebar tree, opening or closing a folder sweeps its row, clicking an endpoint closes marks on it, deleting a folder or endpoint tears or shatters its row, pressing Undo on a toast rewinds it, renaming an endpoint, folder or project underlines the new name, and picking up and dropping a row in a drag play a short effect; with Sound on, moving the pointer over tree rows ticks like a keyboard (the picture for that hover, and a bump when the wheel hits either end of a scrolling sidebar, are off until you tick them in Tune it on your Profile). Typing, focus, variables and copying play effects too: with Sound on every key typed in a text field ticks like a keyboard (the specks and typed letters floating off the caret, and the underline when a field takes focus, are off until you tick them in Tune it on your Profile), Enter in the URL bar and other variable fields draws a slash with a ring and burst, a `{{variable}}` you just typed in the URL lights a check when it has a value or an amber warning and a short shake when it has none, and a copy that went through pops from its button. In the request editors, choosing another method plays a burst, a ring and a frame in that method's colour (blue GET, green POST, yellow PUT, orange PATCH, red DELETE; Go crazy letters the verb), switching between Params, Headers, Body, Auth and Extractions swipes along the tab strip, adding a parameter, header or body row (Fields, form-data or x-www-form-urlencoded) pops the new row in with a mark under it, removing one strikes it out or shatters it, and ticking a row's checkbox plays the small tick while unticking it pulls the bits back in. **Get new token** plays a small ring on its button once the token is stored (off until you tick it in Tune it on your Profile). The top bar, dialogs and sign-in play effects as well: opening or closing the account menu or the environment picker draws a sweep down its edge with a ring at the button, every dialog opens with a frame growing out from it (brackets closing on its corners in the dark theme) and closes with the frame collapsing (confirmation dialogs stay plain, and Search everywhere plays its own effects), choosing another environment, from the picker, Search everywhere or the Variables panel, sweeps the top bar in that environment's colour (a Production-like one, the red **PROD** kind, is heavier and red, and the bar gives a small shake), signing in parts the login card like curtains once the sign-in light has covered the screen (Anime opening adds an "episode one" title card to the first sign-in of the browser session), and logging out closes two curtains over the window without delaying the logout. From Bold up, dropping a `.json` file on the import zone, each line arriving in an import's progress list (a short silent entrance, an ink dash in the light theme or a scan line with one spark in the dark one, at most one every 90 ms so a fast import still lists every line), a finished import, a push bringing new synced endpoints into the sidebar, the sync readiness counts moving and an empty workspace or response panel appearing play effects too, as does a one-time welcome in each browser when the first project opens by itself. Every **Undo** toast plays the undo effect, and copying a response body, a value with a small copy button, a journal response, your Profile token or an import report pops from its button. Anime opening adds title cards and freeze frames when a Workflow run passes or fails. Turning effects on from Off, or picking another level from Bold up while they are on, plays a short gather-and-burst power-up on the account menu button (on every page that has the menu), drawn at the level you picked, so you can preview a level without sending a request; picking Subtle or Off draws nothing. The level and the sound are remembered per browser like the theme, and the level picker is greyed out when your device asks for reduced motion. **Preview tabs** is a checkbox in the same menu, on by default and kept in this browser: untick it and every single click on a sidebar endpoint opens a normal tab instead of an italic preview tab. (Each browser and the desktop app keep their own session, so you can be signed in on your desktop and on the web at the same time and switch between them without logging in again. Signing in again on the *same* browser replaces only that browser's earlier session.) Logging out hides your open tabs, active environment, and cached data from this browser, so the next person to log in on this machine never sees anything left over from your session — but your own tabs aren't discarded: log back in on the same machine and your working set comes right back. Your device preferences (theme, panel widths) were never session data and are unaffected by logging out either way.

Logging out does **not** invalidate your access token — it stays usable with the raw-token login method above even after you've logged out. If you want to actually invalidate it (e.g., you think it leaked), use **Regenerate your API token** in your Profile instead.

A **Login with iSupply** session is different: logging out revokes its token and signs you out of iSupply too, so the next Login with iSupply asks for your credentials again. In the browser you pass through iSupply and land back on the sign-in screen; the desktop app opens a sign-in window briefly.

---

## If you were invited by email

If a project Owner added you by typing your email (rather than picking you from a list of existing users), Postboy created a brand-new account for you automatically, with a randomly generated temporary password. You'll get an email with that password and a **Sign in** link, if your Postboy server has email set up. Otherwise, the Owner will hand you the password directly (however your team normally shares things — Slack, in person, etc.).

Log in with your email and that temporary password. Postboy will immediately walk you through a **"Set your password"** screen — confirm the temporary password once more, then choose your own — before letting you into the rest of the app. After that, it's your account like any other.

---

## Admin-managed accounts

If self-registration is off and nobody's invited you to a project yet, a site admin can create your account directly from **Admin → Users** (visible only to admins — look for the shield icon in the top-right header). See the [Admin guide](admin.md) for what that involves.
