# Product Memory

What the `product-owner` skill and subagent know about Postboy beyond the code: who uses it, what they asked for, what the owner wants, what we shipped for them, and what comes next. Every agent keeps it current. It is how a fresh session knows the product as well as the last one did.

| File | Holds | Updated when |
|:--|:--|:--|
| [users.md](users.md) | Who uses Postboy, their real setups and jobs, recurring pains | We learn something new about a user or their setup |
| [owner-preferences.md](owner-preferences.md) | The owner's product taste as rules, each with the words or decision it came from | The owner states a preference or decides a product question that generalizes |
| [feedback.md](feedback.md) | Requests, complaints and decisions in the owner's words, dated, with what we did | The owner gives product feedback, in any session (CLAUDE.md §1a) |
| [features.md](features.md) | What a user can do today, by module, in user terms, with the job each feature serves | A slice ships a user-visible capability (docs-sync) |
| [priorities.md](priorities.md) | The ranked list of open work with the reason for each rank | The `product-owner` skill's `prioritize` mode, an idea intake, or a run that ships or adds items |

Sources it builds on, without copying them: `PRODUCT.md` (positioning, principles, non-goals), `docs/backlog.md` (full item text), `docs/phase-8.md` (scope), `docs/handbook/` (how each feature works), `docs/audits/` (UX audit evidence).

**Evidence rule.** User evidence is only what the owner said or did, and what an audit observed in the live app. The personas in `PRODUCT.md` are hypotheses about other users. Never invent testimonials, usage numbers or customer quotes.

Last full review: 2026-12-07 (at `b3b6316c`).
