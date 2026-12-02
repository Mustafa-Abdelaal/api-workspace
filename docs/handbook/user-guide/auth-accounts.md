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

The sign-in screen reacts as you go: the disc at the top pulses while Postboy checks your details, the card shakes and the disc dims for a moment when a sign-in fails (the message saying why stays on the card), and when it succeeds the disc opens like an eyelid and its light fills the screen before the workspace fades in. Clicking the disc switches between the light and dark themes, with the new theme growing out of the disc as a circle. If your system is set to reduce motion, none of this moves: the screen just fades onto the workspace and the theme switches at once.

The scenery behind the card is full of small things to spot. In the light theme's desert: a windmill, a rider carrying the mail along the ridge, a telegraph line with a request running down the wire, cacti that flower by day, a signpost, a campfire that is lit at night, circling vultures and a dust devil now and then. In the dark theme's space: a ringed planet, a black hole, a drifting space station, floating duel cards, a passing space whale, ships leaving the warp tunnel, asteroids and a request log in the corner. The scene shifts slightly as you move the mouse, and in the desert the sand blows away from your pointer. With reduced motion everything stands still, and the travellers (the rider, the dust devil, the whale, the ships) stay away.

Now and then a tumbleweed rolls across the desert to a western whistle (your browser plays sound only after you have clicked the page once). For a quiet sign-in screen, use the dark theme; with reduced motion no tumbleweed rolls by on its own. Developers can summon more from the browser console with `postboyTumbleweed()`, as many as they like.

The dark (Duelist) sign-in screen also hides a Rinne Sharingan on a big red moon. Four things wake it: click Itachi's crow on the bottom-left bracket (the crow flies into the portal, and its eye stays lit while the Sharingan is on); click three faint red stars (each adds a circling red mark, the third wakes it); hold the portal for about 1.3 seconds (a ring fills; a short click still switches the theme); or type "naruto" while no field has focus. The same trigger turns it off again, and so does switching to the light theme. While it is on, the whole screen turns red. Pressing **Sign in** pulses the eye at once and it blinks once (two dark lids close over it from the top and bottom, meet in the middle and open again within the same moment, even when a wrong password comes back quickly); when sign-in works, the screen dives through the pupil into black and then fades onto the workspace, and with a wrong password the eye stays on and the card shakes. Developers can toggle it from the browser console with `postboyEye()`, and turn it off with `postboyEye.clear()` (both do nothing in the light theme). With reduced motion the eye does not turn, grow, pulse or blink and there is no dive: the triggers still switch it on and off, and success is the plain fade.

Either way, logging in gives your browser/desktop app a fresh session that stays valid for a long time (about a year by default) — you won't be asked to log in again every day. If a session does end (its token was regenerated or revoked, or it expired), the next time the app checks it you're taken back to the login screen with a **"Your session expired. Sign in again."** notice, so it's clear why.

---

## Your Profile

Click your email in the top-right corner of the workspace header to open your **Profile**. Its own header carries a theme toggle, an **Anime effects** sparkles button next to it (it turns effects off, and back on at the last level you used, Subtle the first time) and a keyboard-shortcuts button too, so you're not stuck without them just because you've navigated away from the main workspace. From here you can:

- **Update your display name.**
- **Change your password** — you'll need to type your current password plus a new one (twice, to confirm).
- **View your access token** — the Access Token section shows the exact string used by the raw-token login method described above (click the eye icon to reveal it, or the copy icon to copy it without revealing it). It stays valid — including across logging out — until you regenerate it.
- **Regenerate your API token** — invalidates every session you currently have logged in anywhere (all devices, all browser tabs) and issues you one brand-new token. Use this if you think a token of yours may have leaked, or just want a clean slate.

---

## Logging out

**Log out** is in the account menu at the right end of the workspace's top bar (the avatar with your initial; its tooltip and the menu's first line are your email, and the menu also holds Profile, Refresh all data, Toggle theme, Anime effects, Anime sound, Preview tabs, Keyboard shortcuts and Coming from Postman), and also in the header of the standalone **Profile** and **Admin Users** pages — so you're never stuck needing to navigate back to the workspace just to sign out. It only ends *this* session. **Anime effects** is a group of five levels in that menu (**Off**, **Subtle**, **Bold**, **Go crazy** and **Anime opening**), off by default, with a separate **Anime sound** switch under it (soft sounds, off by default, which also play when your device is set to reduce motion). The same level picker, a Sound checkbox and a Volume slider sit in the **Anime effects** section of your Profile, and Search everywhere has **Anime effects: next level** and **Toggle anime sound**. Below them, **Tune it** (collapsed until you open it) lists every effect and every sound in three groups by how often they play (Constant, Often, Rare): type in **Filter** to narrow both lists by name, tick or untick each one, drag an effect's strength from 0 to 150 % (0 turns it off), press an effect's play button to see it on its row (at your level, or at the level it starts from when yours is lower or Off; it does nothing when your device is set to reduce motion), press **Play** on a sound to hear it even while Sound is off, read a **Bold+** marker on an effect that only plays from Bold up while you are on a lower level and **Sound off** beside Sounds while Sound is off (your picks are kept), use **All on**, **All off** and **Defaults** for the sounds (only the ones the filter shows, while you have typed one), **Reset** to put everything back (an Undo toast brings your choices back), and **Export settings** to download `postboy-sakuga-settings.json`. Your choices are kept in this browser. **Step combo** and **Green streak** switches are there too, but the effects they control (a counter inside a Workflow run and a badge for runs that pass in a row) arrive with a later update; the switches only save your choice for now. Subtle plays a short hit effect on Send, Save and Workflow runs, a small landing effect when a toast appears (not on the sign-in pages), a short tick when you tick **Required** or **Nullable** on a field (unticking plays nothing) and a theme effect in the new theme's colours when you switch the theme (from the menu, Search everywhere, `Alt+Shift+D` or the Profile and Admin headers' theme button). Bold, Go crazy and Anime opening make those effects bigger and add rings, frames, speed lines, flashes and, on failures, a screen shake. From Bold up, pressing Send squashes it, a finished response wipes down its panel and its status line lands by status (2xx, 3xx, 4xx, 5xx; a 4xx or 5xx also shakes the panel), a Send that gets no answer plays a static over the response panel, and switching the response's Body, Headers, Cookies or Validation tab swipes. Switching, opening and closing a tab, and opening Search everywhere, its first list and picking a result, play short effects (typing clicks with Sound on; its sparks and the arrow-key moves are off until you tick them in Tune it on your Profile). In the sidebar tree, opening or closing a folder sweeps its row, clicking an endpoint closes marks on it, deleting a folder or endpoint tears or shatters its row, pressing Undo on a toast rewinds it, renaming an endpoint, folder or project underlines the new name, and picking up and dropping a row in a drag play a short effect; with Sound on, moving the pointer over tree rows ticks like a keyboard (the picture for that hover, and a bump when the wheel hits either end of a scrolling sidebar, are off until you tick them in Tune it on your Profile). Typing, focus, variables and copying play effects too: with Sound on every key typed in a text field ticks like a keyboard (the specks and typed letters floating off the caret, and the underline when a field takes focus, are off until you tick them in Tune it on your Profile), Enter in the URL bar and other variable fields draws a slash with a ring and burst, a `{{variable}}` you just typed in the URL lights a check when it has a value or an amber warning and a short shake when it has none, and a copy that went through pops from its button. Anime opening adds title cards and freeze frames when a Workflow run passes or fails. Turning effects on from Off plays a short gather-and-burst power-up on the account menu button (or on the sparkles button on the Profile and Admin pages). The level and the sound are remembered per browser like the theme, and the level picker is greyed out when your device asks for reduced motion. **Preview tabs** is a checkbox in the same menu, on by default and kept in this browser: untick it and every single click on a sidebar endpoint opens a normal tab instead of an italic preview tab. (Each browser and the desktop app keep their own session, so you can be signed in on your desktop and on the web at the same time and switch between them without logging in again. Signing in again on the *same* browser replaces only that browser's earlier session.) Logging out hides your open tabs, active environment, and cached data from this browser, so the next person to log in on this machine never sees anything left over from your session — but your own tabs aren't discarded: log back in on the same machine and your working set comes right back. Your device preferences (theme, panel widths) were never session data and are unaffected by logging out either way.

Logging out does **not** invalidate your access token — it stays usable with the raw-token login method above even after you've logged out. If you want to actually invalidate it (e.g., you think it leaked), use **Regenerate your API token** in your Profile instead.

---

## If you were invited by email

If a project Owner added you by typing your email (rather than picking you from a list of existing users), Postboy created a brand-new account for you automatically, with a randomly generated temporary password. You'll get an email with that password and a **Sign in** link, if your Postboy server has email set up. Otherwise, the Owner will hand you the password directly (however your team normally shares things — Slack, in person, etc.).

Log in with your email and that temporary password. Postboy will immediately walk you through a **"Set your password"** screen — confirm the temporary password once more, then choose your own — before letting you into the rest of the app. After that, it's your account like any other.

---

## Admin-managed accounts

If self-registration is off and nobody's invited you to a project yet, a site admin can create your account directly from **Admin → Users** (visible only to admins — look for the shield icon in the top-right header). See the [Admin guide](admin.md) for what that involves.
