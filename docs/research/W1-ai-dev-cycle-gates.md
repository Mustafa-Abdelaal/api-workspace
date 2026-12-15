# W1 How others keep an autonomous AI-built codebase honest

> **Read first:** `00-context.md`. **Goal:** practices from teams that let AI agents ship most of the code, to find checks and habits our cycle lacks.

## Why it matters

Postboy is built in a mostly autonomous loop: a product owner agent keeps the backlog, builder agents implement a slice, an independent reviewer agent reads the diff, mechanical gates run (lint, types, tests, a hook on every commit), a live walk through the app checks the UI, and each commit carries a report. The owner reviews outcomes, not steps. It works, but costs a lot and some defects only appear later (a lagging animation nobody measured, a dev database that missed a migration).

## Questions

1. **Gates that catch what review misses**: mutation testing (Stryker, Infection for PHP), property-based tests, contract tests between the frontend types and backend resources, snapshot and visual regression (Playwright screenshots, Chromatic-style), accessibility checks, bundle-size and performance budgets, architecture tests (PHPArkitect, dependency-cruiser), dead-code detection (knip), type-coverage. Which are worth their runtime for a repo this size, and in what order?
2. **Independent review.** Evidence on whether AI reviewers catch what authors miss, how to make reviewers different (a different model, adversarial prompts, checklists with stable rule ids as we do), and known failure modes (agreeing with the author, missing cross-file effects).
3. **Spec-driven development**: how do teams hold an AI to a written spec (acceptance tests written first, "done when" statements as executable checks)? What does the best-known practice say about keeping specs and code in sync?
4. **Cost control**: published numbers on the cost of agentic loops, the benefit of smaller models for mechanical work, caching, shorter sessions, and splitting work into chunks of 40 to 60 turns. Our measured cost per commit is about 20 to 30 dollars on the top model; what do others report and how do they cut it?
5. **Observability of the loop**: dashboards or logs that show agent success rate, rework, escaped defects and time per slice. A minimal set of metrics a one-person owner can read in two minutes.
6. **Failure handling**: how do others deal with an agent that "fixes" a test instead of the code, weakens a check, or hides a flaky test? Guardrails (protected paths, hooks) and what actually worked.
7. **Human-in-the-loop placement**: where does the owner's attention pay the most (design picks, release gates, sampling commits)? Findings from teams running "agent-first" repos.
8. **Live verification**: practices for letting an agent walk the real app (Playwright MCP, recorded traces, screenshots stored with the commit) and the traps (flaky selectors, clicks on custom selects, timing).

## Already known

Hard rules in this repo: one full test run per feature, no skipped tests, no baseline regeneration, a reviewer on every behaviour change, a product-owner review on every user-visible change, and a docs sync on every behaviour change.

## Limits

Do not propose weakening a gate. Proposals that add a gate must say what runtime it adds and which kind of defect it catches that the current gates miss.

## Hand back

Ten ranked additions (gate or habit, defect class caught, runtime cost, effort), then the three the team should add first.
