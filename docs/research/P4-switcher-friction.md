# P4 Why people leave Postman, and what keeps them in or sends them back

> **Read first:** `00-context.md`. **Goal:** evidence about the first hour of a switcher, so Postboy's setup and onboarding lose nobody to "I'll just use Postman".

## Why it matters

The owner's rule: every moment of friction is a reason to go back to Postman. Most of our users have Postman already configured, and many are from another niche tool (Apidog). Postboy has an import, an export and a "Coming from Postman" word map, but nobody has studied what makes a switch stick.

## Questions

1. **Why people leave Postman** (2024 to 2026): forced accounts and cloud sync, price and plan changes, the removal of the Scratch Pad and offline "lightweight" mode, slowness and memory, bloat. Cite threads, posts and surveys, with dates.
2. **What makes people come back**: migration post-mortems ("I tried Bruno and returned because…"). List the top ten reasons with counts if available.
3. **Import quality as the make-or-break moment.** How well do Bruno, Insomnia, Hoppscotch, Yaak and Apidog import a real Postman collection (environments, scripts, folders, auth, examples)? What do they drop silently, and how do they tell the user? Compare with Postboy's "What changes" report.
4. **First-run patterns** in developer tools that work: empty states, sample projects, a first-request wizard, a checklist, a "what's new" panel, a guided tour, keyboard shortcut hints. What do people actually finish? Evidence from published onboarding studies (not generic SaaS advice).
5. **The time-to-first-success metric**: what is a good number for a developer tool, and how do you test it without analytics (the team has none)? Our cold-test approach is to hand a task to someone who has never seen the app and watch; research how others run these cheaply (five-person usability rule, think-aloud scripts, task lists for API clients).
6. **Behaviour carried from Postman** that people expect without noticing (shortcuts, tab behaviour such as double-click to keep a tab, variable syntax `{{x}}`, the Send button position, the response layout, console). A short checklist to audit Postboy against.
7. **Team switching**: how do teams decide to move a whole group? What do they need (shared workspace import, role mapping, a migration weekend, running both in parallel)?

## Already known

- Postboy has Postman import with a drop report, environment import, token-script conversion to extraction rules, Postman export, a word map, and a planned "What's new" panel.
- No usage analytics, no external users yet: evidence about our users is only what the owner and coworkers say and what cold task tests show.

## Hand back

A ranked list of the ten biggest switching risks, each mapped to what Postboy has or lacks today (the repo owner will fill in what exists), and a checklist for a one-hour first-use test.
