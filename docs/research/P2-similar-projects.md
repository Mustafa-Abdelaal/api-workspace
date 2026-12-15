# P2 Other tools, their selling points, what to copy

> **Read first:** `00-context.md`. **Goal:** a short, honest survey of API clients and API workspaces, picking the selling points and design ideas worth copying.

## Why it matters

Postboy is built by a few people from Postman's shadow. Other tools may already have solved things we are about to design (git-friendly storage, a lightweight desktop app, a command palette, a response viewer, team sharing), and may reveal selling points we undersell.

## Questions

1. **Survey 12 to 15 tools.** At least: Bruno, Hoppscotch, Yaak, Insomnia, HTTPie (desktop and CLI), Apidog, Thunder Client, Requestly, Kreya, Posting (terminal), ATAC, Hurl, Step CI, Scalar, Stoplight, RapidAPI Studio or similar if still alive, Firecamp, plus anything new that appeared in 2025 and 2026. For each: what it is, who builds it, licence and price, stack (Electron, Tauri, web), storage model (files in git, cloud, local database), standout feature, known weakness, community size and last release.
2. **Selling points that win users.** What does each tool put on its landing page, and what do users repeat in reviews? (For example: "your collections are plain files in git", "starts in under a second", "no account needed".) Which of these could Postboy claim, or build cheaply?
3. **Storage and sharing models.** Git-based collections (Bruno), cloud workspaces, self-hosted servers. Postboy keeps data on a server per team. Is there a git or file-export story worth adding (an export that diffs well)? What do users say they gain and lose?
4. **Feature ideas to copy**, each with a screenshot link or description: command palettes, tab and split layouts, response viewers (search, filter, JSONPath), environment compare, request timeline and timing breakdown (DNS, connect, TLS, first byte), network console, test generation from a spec, request chaining visual editor, code generation.
5. **Contract-first and concurrency angle.** Which of these tools check a response against an OpenAPI schema, or test races? If none do, say so: it would confirm Postboy's niche.
6. **Pricing and licence lessons.** What happened to tools that went cloud-only or raised prices (Insomnia account change, Postman plan changes)? What do users expect now?
7. **A positioning sentence.** Based on the above, three honest one-line pitches for Postboy that no listed tool can also say.

## Limits

Postboy is not a product being sold. Look for ideas, not market share. Do not recommend AI features, a plugin marketplace or realtime collaboration.

## Hand back

A comparison table (tool by the columns above), a ranked "copy list" of up to 10 ideas with effort, and the three pitch lines.
