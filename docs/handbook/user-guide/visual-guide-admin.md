# Admin — A Visual Walkthrough

A screenshot-by-screenshot tour of **Admin**: the site-wide user/project management console
reserved for accounts flagged as admins — a permission axis entirely separate from any project's
own Owner/Backend/Frontend/QA roles. This is the *picture book* version — for the complete written
reference (what "admin" means, what you can and can't do here), see the [Admin guide](admin.md)
and its [technical deep-dive](../technical/admin.md).

> **How to read this page:** Every screenshot is followed by a plain-language explanation of what to
> click and why. Some steps also have a collapsed **⚙ Technical note** right under them — that's for
> engineers who want to know what's happening under the hood. If you're not that person, just skip past
> the little arrow and keep reading normally; nothing after it is required to finish the walkthrough.

---

## 1. Admin status doesn't show up unless you have it

Here's the top bar for a perfectly normal, logged-in project Owner — no shield icon anywhere near
their avatar menu (the screenshot predates the menu and shows the email and Log out, the theme and shortcuts icons and a green dot, all of which now live in the avatar menu; the dot shows only when the backend is unreachable or warming up):

![The Postboy top bar for a logged-in non-admin user: logo, environment selector, refresh icon, the Import menu (icon and the word Import), theme/variables/shortcuts icons, a green online indicator, then straight to the user's email and Log out — no admin icon in between](images/admin/01-topbar-non-admin.png)

Admin is a flag on the account, not something you can turn on for yourself. If this account isn't
flagged, there is nothing in the UI to click your way into it.

<details>
<summary>⚙ Technical note</summary>

`is_admin` is a plain boolean column on the `users` table, checked by a dedicated `admin`
middleware in front of every `/api/admin/*` route — completely independent of the per-project
`Owner`/`Backend`/`Frontend`/`QA` role system. A user can be a site admin with zero project
memberships, or Owner on ten projects and not be a site admin at all. There is no code path
anywhere in the app that grants this flag — no self-service promotion, nothing in registration or
invite flows touches it. It's set directly at the database layer by whoever operates the install.
</details>

---

## 2. Trying to reach it anyway

If a non-admin account browses straight to `/admin/users` — a bookmarked link, a typo, curiosity —
it doesn't get in. It lands back on the workspace, with a toast explaining why:

![The workspace, with a red toast in the bottom-right corner reading "You don't have access to this page"](images/admin/02-non-admin-redirect-toast.png)

<details>
<summary>⚙ Technical note</summary>

The frontend route redirects with `<Navigate to="/workspace" replace />` the moment it sees
`!currentUser?.is_admin`, and fires a `toast.error("You don't have access to this page")` in the
same effect so the redirect doesn't look like a broken link. The API-level gate (`EnsureAdmin`
middleware) is what actually matters for security — it responds with a plain, direct `403
Forbidden` to a non-admin caller, unlike this codebase's usual hide-existence `404` pattern for
cross-tenant project resources. That difference is deliberate: hide-existence makes sense for a
project you might or might not belong to, but "is this account an admin" isn't the kind of thing
that needs concealing the same way.

This screenshot was taken on a genuine hard page load (typing `/admin/users` into the address
bar). That path used to drop the toast entirely, because `<Toaster/>` was mounted after the routed
page and subscribed too late to catch a toast fired from the page's very first effect. It now
mounts before the routes, so the toast shows on a hard load, a bookmark, and in-app navigation
alike. In the local dev server the toast appears twice, stacked (visible as a thin sliver behind
it above), because React's StrictMode runs mount effects twice in development. A production build
shows it once.
</details>

---

## 3. What an admin account sees instead

Logged in as an account with `is_admin` set, a shield icon appears in the top bar, right before
your avatar (the account menu; the screenshot below still shows the email and Log out beside the icon):

![Close-up of the top bar's account zone: a shield icon labeled "Site Admin", then the signed-in email (truncated to fit), then Log out](images/admin/03-shield-icon-admin.png)

Its tooltip reads "Site Admin — manages all user accounts, separate from project roles." Click it
to open the Admin console.

---

## 4. The site-wide user list

Admin — Users lists **every account on the install**, not just people on your projects — name,
email, an `admin` badge for other admin accounts, how many projects each user belongs to, and when
the account was created:

![The Admin — Users table: columns for Name, Email, Admin, Projects, Created and a trash-can delete icon on each row, with one row showing a yellow "admin" badge, long test-account emails wrapped onto two lines, and several rows showing project counts as blue links](images/admin/04-admin-users-unfiltered.png)

This install has a few hundred accounts (mostly test/demo data), so the **Filter by name or
email…** box in the top-right narrows it down fast. Filtering to `example.com` brings it down to a
manageable handful, each row ending in a trash-can delete icon:

![The same table filtered to "example.com", showing the first of ~25 matching rows, each with a trash-can delete icon at the right edge of the card](images/admin/05-admin-users-filtered.png)

Long email addresses (like the `e2e.…@test.local` test accounts above) wrap inside their cell
rather than widening the table, so the delete icon stays in view on every row.

---

## 5. Seeing which projects a user is on

Click a user's project count to see exactly which projects they belong to and what role they hold
on each, without needing to open any of those projects yourself:

![The "Projects — Alex Morgan" dialog: three rows, "Northwind Logistics API" (Owner), then "Route Planner API" (Owner) twice — same name, two different projects](images/admin/06-user-projects-dialog.png)

Notice the two identically-named "Route Planner API" rows — this is the exact "multiple people
created a project called the same thing" scenario the **Verified** feature (§9 below) exists to
untangle.

---

## 6. Creating a user directly

The **Create User** panel at the bottom of Admin — Users is a more direct path than the normal
project-invite flow — you set the person's real password yourself, right now, no temporary
password or forced first-login change:

![The empty Create User form: Name, Email, Password, Confirm Password fields, a "Grant admin privileges" checkbox, an "Assign to project (optional)" dropdown defaulted to "No project", a Role dropdown defaulted to "Backend", and a Create User button](images/admin/07-create-user-form-empty.png)

Fill in the fields and click **Create User**. The new account appears in the table immediately,
and the form resets with a confirmation:

![The Users table filtered to "robin", showing the new row "Robin Okafor / robin.okafor@example.com / No projects / 9/24/2026", and the Create User form below it reset to empty with a green "User created successfully." message](images/admin/08-create-user-success.png)

<details>
<summary>⚙ Technical note</summary>

Checking **Grant admin privileges** here is the one exception to "there's no in-app way to grant
the admin flag" — an existing admin can hand it to a brand-new account at creation time, but still
can't retroactively flag an *existing* user through the UI. The **Assign to project (optional)**
dropdown (not pictured mid-selection here — see below) lists every project on the install, not
just ones you belong to, and internally reuses the exact same "add this user to this project with
this role" operation the project Members tab itself calls — just triggered from this entry point
instead of the search/invite UI. Leaving it on "No project" creates a standalone account with no
memberships, as shown above.

This session's automation hit a real, separate limitation trying to screenshot the project picker
open: this install's dev database has ~280 seeded projects, and the dropdown's option list didn't
reliably respond to scripted keyboard/mouse interaction at that size (a known quirk with this
codebase's Base UI `Select` component under automated testing, not something end users would
normally hit with a realistic project count) — so that specific moment isn't pictured, only its
before/after state.
</details>

---

## 7. Deleting a user

Click the trash icon on any row (except your own — see §8) to remove that account. A confirmation
guards against fat-fingering it:

![The "Delete user" confirmation dialog: "Are you sure you want to delete Taylor Quinn? This action cannot be undone. Any Workflows Taylor Quinn created and Workflow runs they triggered, in any project, are deleted too. Request history they sent is kept." with Cancel and a red Delete button](images/admin/09-delete-user-confirm.png)

Click **Delete** to confirm, or **Cancel** to back out. This is a hard, permanent delete — there's
no undo and no soft-delete/trash period. If the user **owns** any projects, the dialog adds a red line
naming them — "This will also permanently delete N project(s) … owns: …" — because those projects are
deleted along with the account. The line about Workflows is always there: Workflows the user
created and runs they triggered go with the account in *every* project, including ones they
don't own. When the user does own projects, its last sentence becomes "…is kept, except in the projects above", since History goes with those projects — see the [Admin guide](admin.md).

---

## 8. You can't delete yourself this way

Filtering down to your own account shows no trash icon at all in its row — the one safety rail on
this feature:

![The Users table filtered to "brooks", showing the signed-in admin's own Casey Brooks row with an "admin" badge and no delete icon in the last column](images/admin/10-self-delete-guard.png)

---

## 9. The site-wide project list

Click **Projects** in the header (or the shield icon takes you to Users first — they cross-link
each other) to see **every project on the install**, regardless of whether you're a member:
creator, endpoint/folder/DTO/environment counts, member count, and creation date, sorted by name so
same-named projects land next to each other:

![The top of the Admin — Projects table: columns Name, Creator, Endpoints, Folders, DTOs, Envs, Members, Created. Several rows share names — "Backend Cannot Delete Project" appears three times, "Backend Member Project" three times — each a genuinely separate project by a different creator](images/admin/11-admin-projects-unfiltered.png)

This is read-only — nothing here lets you open and edit a project's own endpoints or settings
unless you're actually a member of it.

<details>
<summary>⚙ Technical note</summary>

`GET /api/admin/projects` eager-loads `createdBy` and `withCount`s `endpoints`, `members`,
`folders`, `environments`, and `dtos` in one query. `Project::dtos()` is a `hasManyThrough`
relation added specifically for this count, since a DTO belongs to an Endpoint, not directly to a
Project. The members endpoint (`GET /api/admin/projects/{project}/members`) reuses the same
`ProjectMemberService::list()` the project's own Members tab uses, but resolved through
`ProjectService::findAnyForAdmin()` — a plain `findOrFail` with no membership check — making this
the one place in the codebase a project's member list is legitimately readable by a non-member,
safe only because it's gated behind the `admin` middleware.
</details>

---

## 10. Duplicate project names in the wild

Filtering to "Route Planner" surfaces exactly the scenario from §5 — two separate projects, same
name, same creator, neither marked as the canonical one yet:

![The Projects table filtered to "Route Planner", showing two "Route Planner API" rows with an unfilled circular badge icon next to each name, and endpoint/folder/DTO/env/member counts of 0/0/0/2/1 and 4/2/0/2/1 respectively](images/admin/12-duplicate-names-unverified.png)

Click a project's member count here too — it opens the exact same members dialog as the Users
page's project-count link:

![The "Members — Route Planner API" dialog showing one row: Alex Morgan, alex.morgan+guide@example.com, Owner](images/admin/13-project-members-dialog.png)

---

## 11. Marking one project Verified

Click the badge icon next to a project's name to mark it **Verified** — the canonical copy your
team should actually use when duplicate names like this exist:

![The same filtered Projects table, now with the second "Route Planner API" row (the one with 4 endpoints) showing its badge icon filled in blue, while the first row's badge remains an unfilled outline](images/admin/14-verified-toggle-on.png)

It's a plain on/off flag with no uniqueness constraint by name — marking one verified does **not**
automatically un-verify any other project sharing that name. That judgment call is yours to make
and revisit.

<details>
<summary>⚙ Technical note</summary>

`projects.is_verified` is deliberately **not** in `Project::$fillable` — `ProjectService::setVerified()`
writes it via `forceFill(['is_verified' => $verified])->save()`, so the only way to flip it is
`PATCH /api/admin/projects/{project}/verify`, gated behind the `admin` middleware. A project
Owner's own `PATCH /api/projects/{project}` update endpoint cannot touch this field, even for their
own project.
</details>

---

## 12. The badge isn't admin-only — regular users see it too

Marking a project verified isn't just cosmetic for the Admin console — it surfaces to every member
of that project, everywhere the project name appears. Logging back in as a regular project Owner
(not an admin), the sidebar now shows a verified checkmark next to the project they were told to
treat as canonical:

![The workspace sidebar: one "Route Planner API" now shows a small blue checkmark badge right after its name, while its same-named sibling and "Northwind Logistics API" show none](images/admin/15-verified-badge-sidebar.png)

The same badge also appears on that project's own Settings → Overview tab — see the [Project
Management visual guide](visual-guide-project-management.md) for that screen.

---

## What Admin doesn't do

Nothing here is a backdoor into a project's actual content. Seeing a project (or peeking at its
member list) on this console doesn't let you open, edit, or send requests against its endpoints,
folders, or contracts — every other project-scoped operation still requires an actual membership,
the same as it would for anyone else. If an admin genuinely needs to work inside a project they're
not a member of, someone has to add them the normal way.
