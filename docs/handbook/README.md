# Postboy Handbook

Postboy is this workspace's product name — the Postman-style request runner and API-contract tool that the rest of this repo builds. The [root README](../../README.md) has a terse, cheat-sheet-style "Feature Guide" for people who already know the app and just need a reminder of where a button lives.

This handbook is the opposite: a proper walkthrough. Every module gets two documents:

- **User Guide** — "how do I actually do this," written for someone who has never opened the app before. Plain language, step-by-step, screenshots-in-words.
- **Technical Deep-Dive** — "how does this actually work," written for someone who wants to understand the mechanism (client vs. server, what's stored where, why a design choice was made) without reading source code. No function names, no class names — concepts only.

Some flows also get a **Visual Guide** — an actual screenshot-by-screenshot walkthrough instead of prose, for the parts of the app someone's first day depends on most. The first one covers signing in, registering, and being invited to a project: [Getting Started — A Visual Walkthrough](user-guide/visual-guide-getting-started.md). The second covers creating and importing Endpoints, then the API contract system — DTOs, Resources, drift detection, and Examples: [Endpoints & the API Contract — A Visual Walkthrough](user-guide/visual-guide-endpoints-and-contract.md). The third builds a Workflow end to end against the built-in Concurrency Fixture practice target — chaining requests, racing one across many threads, and reading the results (including what genuine multi-worker parallelism finds that a single-worker dev server can't): [Workflows & the Concurrency Fixture — A Visual Walkthrough](user-guide/visual-guide-workflows.md). The fourth covers Folders — creating, nesting, renaming, deleting, and drag-and-drop reorganizing Endpoints in a project's sidebar: [Folders — A Visual Walkthrough](user-guide/visual-guide-folders.md). The fifth covers Projects & Project Settings — creating a project, its settings tabs (all but Integrations), and the Environments & Variables panel's four scope layers: [Project Management — A Visual Walkthrough](user-guide/visual-guide-project-management.md). The sixth covers History — viewing a saved Endpoint's shared request log, inspecting a past entry, resending it with Load into Run, saving one as an Example, the credential masking rule (`Authorization` and API keys), and the separate local journal for Scratchpad requests: [History — A Visual Walkthrough](user-guide/visual-guide-history.md). The seventh covers Admin — the site-wide user/project console reserved for admin-flagged accounts, what a non-admin sees when they try to reach it, creating and deleting users, and marking a project Verified: [Admin — A Visual Walkthrough](user-guide/visual-guide-admin.md).

## The modules

Every module now has both a User Guide and a Technical Deep-Dive.

| Module | What it does | Guide |
|---|---|---|
| **Auth & Accounts** | Registering, logging in (password, a raw access-token string, or **Login with iSupply** where it is switched on), profile, password changes, API-token regeneration. Registration is invite-only by default — an admin or project owner brings you in. | [User](user-guide/auth-accounts.md) · [Technical](technical/auth-accounts.md) |
| **Projects & Project Settings** | The top-level container for everything: general info, Base URL, default auth, default headers, and team membership with roles. | [User](user-guide/project-management.md) · [Technical](technical/project-management.md) |
| **Environments & Variables** | Four layers of `{{variable}}` values (session, environment, project, global) that get resolved into your requests, plus named environments ("Local," "Staging," "Production") you can switch between. Covered as part of Project Settings. | (see above) |
| **Folders** | Drag-and-drop grouping of Endpoints inside a project's sidebar, nested up to 20 levels deep. No behavior beyond organization. | [User](user-guide/folders.md) · [Technical](technical/folders.md) |
| **Endpoints & Request Builder** | Building, saving, and sending requests; defining what a request's body should look like (a DTO) and what its response should look like (a Resource); checking whether a live response still matches what you documented. | [User](user-guide/endpoints.md) · [Technical](technical/endpoints.md) |
| **History** | A server-side log of every request sent against a saved Endpoint (visible to the whole team), plus a private local log for one-off requests that aren't tied to any Endpoint. | [User](user-guide/history.md) · [Technical](technical/history.md) |
| **Workflows** | Chain multiple requests into a repeatable sequence, and fire any one step from many simultaneous threads to hunt for race conditions. The flagship concurrency-testing tool. | [User](user-guide/scenario-suite.md) · [Technical](technical/scenario-suite.md) |
| **Concurrency Fixtures** | A tiny built-in practice target with a deliberately unsafe counter, so you can try Workflow race-testing without needing a real bug to hunt first. Covered inside the Workflow guides. | (see above) |
| **Coming from Postman** | Which Postboy word is your Postman word: collection, runner, scripts, variables and where they differ. | [User](user-guide/coming-from-postman.md) · (none — a word map; also in the app, from the account menu or Search everywhere) |
| **Admin** | Site-wide user/project management for accounts flagged as admins — a permission axis entirely separate from any project's own roles. | [User](user-guide/admin.md) · [Technical](technical/admin.md) |
| **Health** | A single unauthenticated "is the backend alive" check, surfaced as the colored dot in the top bar. | [User](user-guide/health.md) · [Technical](technical/health.md) |

> **A naming note:** the feature is called a **Workflow** everywhere you can see it. Its API routes and database tables keep the older name `scenario-suites` (renaming them would break existing integrations), so you'll meet that name only in the technical guide and in raw API responses.

> **What happened to "Teams"?** You may spot a `Team` concept in the data model. It predates the current project-membership system and isn't wired up to anything you can reach in the app today — there's no UI for it. Projects, not teams, are the real container for who-can-see-what. Safe to ignore.

## Changelog — patch notes for every release

Curious how Postboy got here? [`changelog/`](changelog/README.md) has one doc per tagged release, from [the initial `v1.0.0` launch](changelog/v1.0.0.md) (a full "everything you get on day one" rundown) through every patch after it — same fun, plain-language tone as the rest of this handbook, with `⚙ Technical note` asides on the releases that had a real engineering story. It's a history, not a living reference — for what the app does *today*, use the module table above.
