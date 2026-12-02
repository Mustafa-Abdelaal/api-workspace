# Getting Started — A Visual Walkthrough

A screenshot-by-screenshot tour of the very first thing anyone does in Postboy: signing in, creating an
account, and — if someone invited you rather than you signing up yourself — what that invite actually
looks like on both sides.

This is the *picture book* version. For the complete written reference (every field, every edge case),
see the [Auth & Accounts guide](auth-accounts.md) and the [Project Settings guide](project-management.md#5-members--roles).

> **How to read this page:** Every screenshot is followed by a plain-language explanation of what to
> click and why. Some steps also have a collapsed **⚙ Technical note** right under them — that's for
> engineers who want to know what's happening under the hood. If you're not that person, just skip past
> the little arrow and keep reading normally; nothing after it is required to finish the walkthrough.

---

## 1. Signing in

This is the first thing you see when you open Postboy without an active session. Click the glowing disc
above the card to switch between the dark "Duelist" look and the light "Wanderer" desert look — it's the
same theme preference used throughout the rest of the app.

![The Sign In screen: a full-bleed animated backdrop (dark "Duelist" theme shown here) with the Bolt Dart wordmark and a glowing disc above the card — the same disc doubles as the theme toggle](images/getting-started/01-login-full.png)

The card itself has two tabs — most people only ever use the first one:

![Close-up of the Sign In card, Email / Password tab active, with empty Email and Password fields](images/getting-started/02-login-card.png)

1. Type your **email** and **password**.
2. Click **Sign in**.

That's it — you'll land in your workspace.

<details>
<summary>⚙ Technical note</summary>

Both login methods below hit the same backend endpoint; which one runs is decided purely by which
fields are present in the request. A wrong email and a wrong password both produce the exact same
generic "credentials are incorrect" message — that's deliberate, so a failed login never confirms
whether a given email even has an account. A successful login always includes a `device_name`: the web
app sends `Web Browser · <id>`, with an id it generates once and keeps in local storage, so each browser
and the desktop app have their own session and stay signed in side by side (a login without one, such
as a project's Default login, gets the device `postboy-login`).
</details>

### The other tab: signing in with a token

![Close-up of the Sign In card with the Token tab active: an Access Token field reading "Paste your access token here…" and a help line under it, "From Profile → Access Token"](images/getting-started/03-login-token-tab.png)

Instead of email + password, you can paste a raw **access token** string directly and sign in with no
password at all. Most people will never touch this — it exists as a convenience for developers and
testers who already have a token in hand (for example, copied out of a seeded test account) and just
want to log in as that account without knowing its password.

<details>
<summary>⚙ Technical note</summary>

This path deliberately bypasses the framework's usual hashed-token comparison and matches the pasted
string against the stored token value directly. In practice that means **anyone who can read a row out
of the access-token table can log in as that account, no password required.** It's a development/QA
convenience, not a production-grade credential exchange — never treat a copyable token value as
something safe to leave lying around.
</details>

---

## 2. Creating an account (Register)

If self-registration is turned on for your install, you'll see a **Create one** link at the bottom of
the Sign In card. If you don't see it, registration is closed and you'll need someone to invite you —
skip ahead to [§3](#3-getting-invited-to-a-project).

Clicking it takes you to the registration screen:

![The empty Create Account screen: Name, Email, Password, and Confirm Password fields](images/getting-started/04-register-empty.png)

Fill in your name, email, and a password (at least 8 characters, typed twice to confirm):

![The Create Account screen filled in with a sample name, email, and matching passwords](images/getting-started/05-register-filled.png)

Click **Create account** and you're in immediately — there's no "check your email to verify" step.

<details>
<summary>⚙ Technical note</summary>

Whether registration is open at all is a single global flag on the server, off by default — when it's
off, the endpoint refuses every request outright before it even looks at the submitted form. When it's
on, the only server-side requirements are a unique email and an 8-character password; there is no
email-verification flow anywhere in the system, so a successful `POST /register` logs you in in the
same response.
</details>

A brand-new account has no projects yet, so the workspace opens on its empty screen:

![The empty workspace right after registering: "No projects yet" in the sidebar, "Create a project to get started", three cards describing Request Schemas, Drift Detection and Workflows, and two actions — "Create your first project" and "Or send a quick request"](images/getting-started/06-workspace-first-landing.png)

Click **Create your first project** to set one up (you'll need one before you can invite anyone — see
[§3](#3-getting-invited-to-a-project)). If you only want to fire off a single request right now, click
**Or send a quick request** instead — it opens a blank, unsaved request tab that needs no project at
all.

Either way, notice your avatar (a circle with your initial) now appears top-right; hovering it shows your email, and its menu holds **Log out**. (The screenshot below predates the avatar menu and still shows the email and **Log out** button side by side.)

![The top bar after logging in, showing the Postboy wordmark, environment selector, and the signed-in user's email with a Log out button](images/getting-started/07-topbar-loggedin.png)

---

## 3. Getting invited to a project

Most people using Postboy day-to-day didn't register themselves — a teammate who already has a project
added them to it. This section shows both sides: what the **project Owner** does, and what **you** see
the first time you sign in afterward.

> Skip to [§4](#4-your-first-login-after-being-invited) if someone has already invited you and you just
> want to know what happens next.

### The Owner's side: the Members tab

Every project has a **Members** tab (Project → **⚙ settings icon** → **Members**). Fresh, with no one
else added yet, it looks like this:

![The Members tab: a "Roles" label with an info icon, then only the Owner (Alex Morgan) and an empty "Invite member" search box](images/getting-started/08-members-tab-empty.png)

There are two ways to invite someone, depending on whether they already use Postboy.

#### Case A — they already have an account

Start typing their name or email in the **Invite member** box. Existing accounts show up as a
dropdown:

![Typing "Sam" into the invite box, with a matching search result "Sam Rivera — sam.rivera@example.com" shown below it](images/getting-started/09-invite-search-results.png)

Click their name, pick a **role** (Backend, Frontend, or QA — see the
[roles table](project-management.md#roles) for what each can do), and click **Add**. No role is picked
for you, so **Add** stays disabled until you choose one:

![Sam Rivera selected in the invite box, with the role dropdown set to Backend and an enabled Add button](images/getting-started/10-invite-selected-role.png)

They're now a member — no further action needed on their end, they'll see the project the next time
they load Postboy:

![The Members list now showing Sam Rivera as a Backend member, below the Owner](images/getting-started/11-members-existing-added.png)

#### Case B — they don't have an account yet

If what you type looks like an email and no account matches it, Postboy offers to create one for them
right there:

![The invite box showing "No existing account for jordan.lee+guide@example.com — provision one with a generated temporary password", with a Name field below it](images/getting-started/12-invite-new-email.png)

Type their display name, pick a role and click **Invite** — Postboy creates a brand-new account for them with a
random temporary password:

![The provision panel with "Jordan Lee" typed into the Name field and an enabled "Invite jordan.lee+guide@example.com" button](images/getting-started/13-invite-new-name-filled.png)

They now show up under **"Pending — not yet signed in,"** with their password masked by default:

![The Pending section showing Jordan Lee with a masked, dot-filled password field](images/getting-started/14-pending-member-masked.png)

If your server has email set up, Jordan is also emailed this password with a **Sign in** link. Either
way, you can click the eye icon to reveal it (or the copy icon to copy it) and hand it to them however
your team normally shares things — Slack, in person, whatever's normal for you:

![The same row with the password revealed as a readable, space-chunked string](images/getting-started/15-pending-member-revealed.png)

Here's the Members tab with everything in it at once — the Owner, an active member, and one pending
invite — as a quick reference for what the finished picture looks like:

![The full Members tab: Owner Alex Morgan, active member Sam Rivera (Backend), and pending invite Jordan Lee with a revealed password](images/getting-started/16-members-full-overview.png)

<details>
<summary>⚙ Technical note</summary>

A provisioned account gets three things atomically: a random password, a `must_change_password` flag,
and that same random password stored a second time in a reversible, encrypted form — solely so the
inviting Owner can come back later and re-reveal it. The `must_change_password` flag is what drives the
forced screen in the next section; nothing about a provisioned account is otherwise different from a
normal one. If you cancel a pending invite before the person ever logs in, the whole placeholder account
is deleted along with it — nothing orphaned is left behind.
</details>

---

## 4. Your first login after being invited

If you were the person just provisioned (like Jordan, above), here's what you'll see.

Log in normally with your email and the temporary password you were given:

![The Sign In screen with an email and a temporary password already typed into the fields](images/getting-started/17-login-with-temp-password.png)

Instead of landing in the workspace, Postboy stops you here first:

![The "Set your password" screen: Confirm Temporary Password, New Password, and Confirm Password fields, all empty](images/getting-started/18-set-password-empty.png)

Re-type the temporary password to confirm it, then choose — and confirm — your own real password:

![The same screen filled in with the temporary password confirmed and a new password entered twice](images/getting-started/19-set-password-filled.png)

Click **Set password**. You won't be able to use the rest of the app until you do this — but once it's
done, you land straight in the workspace, already able to see the project you were invited to:

![The workspace after finishing password setup, with the invited project already visible in the sidebar](images/getting-started/20-jordan-workspace-landed.png)

<details>
<summary>⚙ Technical note</summary>

Completing this screen is an ordinary password-change call that also clears the `must_change_password`
flag and wipes the encrypted temporary-password copy the Owner could see in §3. After that point, the
account is indistinguishable from one that registered normally — there's no lingering trace of the
provisioning step.
</details>

---

## 5. Signing out

**Log out** lives in the account menu: click your avatar in the top-right corner of the workspace header (the menu's first line is your email, and it also holds Profile, Refresh all data, Toggle theme, Anime effects (five levels), Anime sound, Preview tabs, Keyboard shortcuts and Coming from Postman). The screenshot below predates the menu and shows the old side-by-side email and button:

![Close-up of the top bar's user area, showing an email address and a Log out button](images/getting-started/21-topbar-logout-button.png)

Clicking it takes you straight back to the Sign In screen. It only ends *this* browser session — if
you're logged in elsewhere (another device, another browser), that stays active.

<details>
<summary>⚙ Technical note</summary>

Client-side, logging out always clears local session state, cached data, and open-tab state regardless
of whether the server-side "delete this token" call actually succeeds — deliberate, so that even an
already-expired session can still be "logged out of" locally, and nothing from one person's session can
leak into the next person's if a machine is shared. Your own unsaved endpoint edits (minus secrets you
typed) and last project are kept in this browser for your next sign-in; only your account gets them back. Server-side, only the current session's token is
deleted; every other device or tab you're logged in on elsewhere is untouched.
</details>
