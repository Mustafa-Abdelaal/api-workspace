# Admin — User Guide

> Prefer pictures? [Admin — A Visual Walkthrough](visual-guide-admin.md)

Separate from any project's own roles (Owner/Backend/Frontend/QA), a handful of accounts are flagged as **site admins** — the shield icon in the top-right of the workspace header (visible only to admins) opens the **Admin** console. Its own header (Admin Users and Admin Projects) carries the same avatar account menu as the workspace and the Profile page, with theme, Anime effects, Keyboard shortcuts and Log out inside it.

Being an admin has nothing to do with which projects you belong to or what role you hold on them — it's a site-wide flag, and there's currently no in-app way to grant it to yourself or anyone else; it's set directly by whoever manages the install.

## What you can do here

- **See every user on the install** — not just people on projects you belong to.
- **Create a new user account directly** (the form is at the top of the Users page) — name, email, and a real password you set yourself (not a generated temporary one, and no forced "change your password" step — the account is ready to use immediately). Handy when self-registration is off and you want to bring someone in without going through a project invite.
  - Optionally, add them straight into one of your projects with a chosen role in the same step — a shortcut around the normal per-project invite flow.
- **Delete a user account.** You can't delete your own account this way, as a safety rail. Deleting a user also permanently deletes **every project they own** (created), with everything in it — the confirmation dialog names those projects before you confirm. Projects they were only a member of survive, but any **Workflows they created** there, and the **Workflow runs they triggered** (including on teammates' Workflows), are deleted with the account — the dialog says this too. Request History entries they sent are kept, except inside the projects they owned (History belongs to endpoints, so it goes with the project).
- **See every project on the install**, on its own **Admin — Projects** page (linked from the Admin — Users header, and vice versa) — regardless of whether you're a member of it. For each project you get: who created it, how many endpoints/folders/DTOs/environments it has, its member count, and when it was created. This is a read-only overview; managing a project's own settings still happens from inside that project.
- **View a project's member list** without joining it — click the member count to open a dialog listing everyone on that project and their role.
- **View which projects a user is on** — click the project count on the Users page to open a dialog listing that user's projects, roles, and verified status.
- **Mark a project "Verified"** — a small blue checkmark toggle sitting right next to the project name. This exists for the "multiple people created a project called the same thing" problem: if several projects share a name, mark the one your team should actually use as verified so nobody works in the wrong copy by mistake. The sidebar also tells same-named projects apart by itself: each copy shows a grey hint beside the name: its owner (**by you** for your own) when every owner differs, otherwise its description, or its creation date and time. It's a plain on/off flag per project — marking one verified does **not** automatically un-verify any other project with the same name; that's on you to manage. The verified badge isn't admin-only cosmetics — it also shows to regular users wherever a project name appears (the workspace sidebar, the project's own Settings → Overview tab), so your whole team can see it, not just admins.

## What this doesn't do

The Admin console doesn't give you membership or editing rights inside a project you're not a member of — seeing a project (or its member list) doesn't let you open and edit its endpoints, folders, or contracts. It's a site-wide account/visibility tool, not a backdoor into every project's content.
