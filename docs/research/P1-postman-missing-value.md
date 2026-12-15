# P1 The most valuable Postman features we still lack

> **Read first:** `00-context.md`. **Goal:** a ranked list of Postman capabilities that Postboy's real users would miss, with how often each is used and how big it would be to build.

## Why it matters

Most Postboy users are Postman switchers with Postman still set up. Any missing habit is a reason to go back. The owner's own rule: *a gap that sends users back to Postman ranks above polish*. The owner has already cut a list (below), so we want what is left, plus things we have not thought of.

## Questions

1. **A complete map of Postman's current feature set** (2026): requests and collections, environments and variables, Runner and data files, tests and scripting (`pm.*`), Flows, mock servers, monitors, API documentation, API Network, Collaboration and workspaces, Postbot, schema and contract validation, code generation, history, Vault and secrets, cookies and certificates, Interceptor, Newman and the CLI, fork and merge, protocols (GraphQL, gRPC, WebSocket, MQTT).
2. **Usage and value evidence**: Postman's own State of the API reports, community threads, forum "most used feature" and "what I'd miss" discussions, Reddit and Hacker News migration stories. Which features do people name when they say "I can't leave Postman because…"? Cite each. Separate what individuals use from what teams use.
3. **Filter by us.** Remove what is a non-goal or already dropped (listed below). For what remains, say how a Postboy user with a contract-first, team, Laravel-backend setup would use it, and rate: value (1 to 5), how often, effort (S, M, L), and whether it fits our "no scripting engine, no AI" rules.
4. **The CLI and CI question.** Postman's Newman and CLI let people run collections in a pipeline. Does Postboy need a headless runner for Workflows (the team's deploy pipeline already pushes the contract to Postboy)? How do competitors (Bruno CLI, Hurl, Insomnia `inso`, Newman) do it, and what would a minimal one look like inside our rules (the client is the only dispatcher: a CLI is a client)?
5. **Scripting without a script engine.** The owner's most-used Postman scripting is saving a token from a login response (already covered by extraction rules). What else do people do in scripts that structured rows could cover (set a variable from a header, generate a value, pick from a list, delay, conditional skip)? A table of "script use cases" with a no-scripting answer for each.
6. **Hidden gems**: smaller Postman features that people love and that cost little (for example, a variable quick-look, request tabs and grouping, a console, a visualizer, bulk edit, a "send and download", importing from cURL).
7. **Where Postman is weak and we are strong**, to protect: its complaints list (slowness, forced login and cloud, price changes, bloat), so Postboy's marketing line is built on proof.

## Already dropped by the owner (do not rank)

Cookie jar, AWS and other login types, client certificates and proxy, HAR and Insomnia import, streaming replies, mock server, comments, public docs page, Workflow runs from a data file, HEAD and OPTIONS, project-wide History. Pre-request scripts and Postman two-way sync are on the "won't do" list.

## Already planned (do not rank)

Compare environments side by side, folder check, copy a bug report, file upload in Workflows, dynamic variables (`$guid`, `$timestamp`, `$randomInt`, `$randomEmail`), a per-request wait time.

## Hand back

A top-10 ranked table (feature, who uses it, evidence, value, effort, fits our rules?), then the CLI verdict, then the "script use cases" table.
