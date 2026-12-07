# Users

## The owner: the one user we know first-hand

The owner builds Postboy and uses it every day on their own work, so their setup is the best evidence we have. Treat what they hit as what a real team hits.

- **Role.** Backend lead on Laravel APIs, and also the person deciding Postboy's product direction. Thinks in Postman terms: Postman is the reference for what "normal" feels like.
- **Main backend: PMS.** A multi-tenant Laravel API that pushes its OpenAPI contract into Postboy through Source Sync (`php artisan postboy:sync`, integration key `pms`), from the deploy pipeline per environment and from developers' machines with personal sync codes. About 120 synced endpoints, grouped into folders by tag.
- **Multi-tenant auth.** Tenant routes sign in at a tenant login endpoint; landlord (central) routes sign in at a separate landlord login. Today one Project Default Auth plus Login Token Automation covers the tenant side, and the landlord token is copied into a variable and set on each landlord endpoint by hand (2026-10-22).
- **One login, several roles.** Other systems they build (seller / buyer / admin) share one login endpoint but show each role a different system. Switching role today means editing the project auth each time (2026-10-22).
- **Team on a project.** Backend developers sync and edit; frontend, mobile and QA members mostly read, run and test, often without edit rights. Every member should be able to run Workflows and use personal values (2026-10-19).
- **Ways in.** Mostly the web app (2026-10-15 bundle decision: "web is majority"); the Electron desktop app for localhost, VPN and internal hosts.
- **Outside teams want to push too.** Teams whose repos the owner can't touch, some not on Laravel, want to integrate with Source Sync by calling the sync endpoint from their own commands and pipelines (2026-11-24, POSTBOY-API-PROJECT).
- **Part of iSupply.** *"postboy is technically part of isupply company"* (2026-11-29). Other iSupply back offices sign in through iSupply IAM, and Postboy is getting the same sign-in (ADR 040). About two coworkers now use it as an internal tool, working on iSupply project APIs in Postboy instead of Postman (2026-12-07). It is not commercial.
- **Browsers and files.** Effects are used in Firefox as well as Chrome (2026-12-02), and requests with file uploads are real work: without them the owner went back to Postman (2026-11-29).
- **Migrating from Postman.** Brings existing Postman collections, environments and habits (token scripts, the Runner, environment files) and expects them to survive the move both ways.
- **Most users are switchers.** Most users come from Postman, some from niche tools like Apidog, and keep their old tool set up beside Postboy. When something isn't obvious or setup is tedious, going back costs them nothing (2026-10-23).

## Personas (from PRODUCT.md; hypotheses, not observed)

| Persona | Main job in Postboy | What hurts them most |
|:--|:--|:--|
| Backend developer | Publish the contract once; keep it current from code | Repeating explanations; synced endpoints that lose the team's values or docs |
| Frontend / mobile developer | Read the contract, run real requests, trust field shapes | Missing descriptions, examples and sample values on synced endpoints; reading raw JSON |
| QA engineer | Run flows and races, prove behavior, keep evidence | Unreadable failed runs, role walls, auth juggling between test accounts |

## Recurring pain themes (from the feedback log and audits)

1. **Auth juggling.** Tokens copied by hand, several logins (tenant/landlord, seller/buyer/admin), tokens leaking into shared places. See AUTH-PROFILES and HIST-MASK in `docs/backlog.md`, and the auth rows in [feedback.md](feedback.md).
2. **Synced endpoints must be ready to use.** A pushed endpoint should arrive with docs, examples, sample values and a host, and keep what the team adds.
3. **Nothing lost when switching from Postman.** Import and export round trips, environments, scripts' common patterns, Runner parity.
4. **Personal vs shared.** What I do (environment choice, overrides, local pushes, test values) must never change what teammates see.
5. **Hands-off.** The owner wants the product and its development to need as few manual steps as possible.
6. **Big responses and replaying the past.** Real users read large lists (500 items), want to try inputs while the response stays in view, and go back to History for yesterday's working request, expecting to reuse it and to compare it with today's. See the 2026-11-09 rows in [feedback.md](feedback.md) and UX-response-fills-space … UX-response-fullscreen in `docs/backlog.md`.
