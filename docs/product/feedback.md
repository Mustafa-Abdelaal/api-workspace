# Feedback Log

Requests, complaints and decisions from the owner, newest first. Quote their words when we have them; mark a paraphrase as one. **Outcome** says what we did (commit, backlog id) or that it's still open. Append in the same session the feedback is given (CLAUDE.md §1a).

| Date | Area | What the owner said or decided | Outcome |
|:--|:--|:--|:--|
| 2026-10-22 | UX | *"I don't think our product is accessible/intuitive enough"*; asked how to run a full audit round for issues like the override one. Decided on the proposed cold task test: whole product, as a permanent `/ux-audit` mode, and a teammate session later. | Backlog ⚑ UX-AUDIT-TASKS |
| 2026-10-22 | Variables | Tried to override a shared variable on dev with their own credentials from the Variables panel and couldn't find how: *"as a user opening variables tab I couldn't figure it out as there's no add buttons or anything"* (knew the hover-a-variable path only from building it). | Backlog VAR-OVERRIDE-ADD (proposed) |
| 2026-10-22 | Auth | Multi-tenant app: the project auth serves the tenant login, so landlord endpoints need their token copied into a variable and set on each endpoint by hand. Seller / buyer / admin share one login, so switching role means changing the project auth every time. Wants named auth profiles ("tenant user", "landlord", "seller"…), each with its own credentials and endpoints, and a quick switch that logs in at once and flags a failure: *"I can immediately and freely switch between different application experiences on the fly!"* | Backlog AUTH-PROFILES (proposed, design pending) |
| 2026-10-22 | Process | *"I want the implementation to be more hands-off."* Agreed agents may mint dev login tokens for live checks. | `scripts/dev-login.sh` |
| 2026-10-22 | Process | Wants a product-owner role in the workflow that knows the product and users, suggests what they need before they ask, ranks the backlog and reviews what ships for product fit. | `product-owner` skill and subagent, `docs/product/` |
| 2026-10-20 | Sync | Synced endpoints' method, path and query keys in the Run view: *"users can try and change things but they don't get saved."* | F24-RUN, 522f395 |
| 2026-10-20 | Run view | *"why not have those parameters literally be a new ENUM type here? where user can pick only from the available values?"* | ENUM-INPUT, 1174db9 (shipped warn-not-block; strictness to confirm) |
| 2026-10-19 | Workflows | *"I want to make workflows usable to anyone."* | WF-ANY-01, 2de3362 |
| 2026-10-19 | Sync | Name, description and folder of synced endpoints: *"No point in making anything editable if we're not gonna persist it (gone with next sync)."* | ADR 038, F24a/b (4bf9868, d2c1e88) |
| 2026-10-19 | Sync | File import into an integrated project: *"Keep it this way where a sync from an integrated project resets everything."* Safety net: *"Let's increase the safety tolerance to 10 instead of 5."* | ADR 037 §5; 28b3a3a |
| 2026-10-17 | Postman | Decided the Postman-switch audit: import environments, keep token scripts as extraction rules, an export that runs in Postman, say what an import drops. | UX-postman-env-import, UX-import-token-script, UX-export-roundtrip, UX-import-silent-changes (shipped 2026-10-21/22) |
| 2026-10-15/17 | Environments | (Paraphrase) Dev, staging and prod are pushed by the deploy pipeline; "deleted in git" should mean "deleted on deploy"; developers' local testing collides and piles up stale environments; QA should never see someone's local work. | ENV-01, F17–F23 |
| 2026-10-15 | Scope | Postman two-way sync and a full script engine: won't do (conflict with PRODUCT.md pillars). | Backlog Won't do |
| 2026-10-15 | Safety | Production environments: confirm before any write Send or Workflow run, once per login. | 616ef36 |
| 2026-10-09 | Process | On parked design questions: *"those are design decisions which I feel like you can answer yourself by checking best practices and what actual big apps do? if you still need my actual feedback ... show me a demo I can pick from"* | Owner preference 15 |
