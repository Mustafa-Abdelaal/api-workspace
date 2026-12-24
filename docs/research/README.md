# Research briefs

> **Read this first.** These are 18 small research questions about Postboy, each in its own file, written so a research agent can pick one up cold. Nothing here is decided. Findings come back into `findings/`, and the product owner turns the good ones into backlog entries. Start with `00-context.md`, then take any one brief.

**2026-12-24:** all 18 findings are in [findings/](findings/). The proposals drawn from them are in [the backlog](../backlog.md), under "Proposed 2026-12-24".

## What the research is for

Postboy is a contract-first API workspace (a Postman alternative for a small team at iSupply) with a built-in concurrency tester. The owner wants outside evidence for four things:

1. **Breaking limits we accepted as fixed.** Example: browsers allow 6 connections per host, so a Workflow with 50 threads is throttled to 6. The owner dropped part of the vision because no way around it was found. The research looks for ways nobody here has thought of.
2. **Finding the next valuable features**: what Postman does that we don't, and what similar tools sell that we could copy.
3. **Making the app faster, clearer and nicer to use**: animations, reading big responses, the sidebar tree, first-hour experience.
4. **Checking our own stack and workflow** against what else exists, and changing it only if the evidence is strong.

## How to take a brief

1. Read `00-context.md` (what Postboy is, what it will never do, how requests are sent today).
2. Read your brief. Each has: why it matters, the questions, what is already known (do not redo it), limits, and what to hand back.
3. Write the answer to `findings/<brief id>-<slug>.md` using the format below.

## Rules for the findings

- **Cite every claim**: a link and its date. Prefer official docs, specs, source code and measured benchmarks over blog opinion. Mark opinion as opinion.
- **Label confidence**: *verified* (read the spec or code, or ran it), *reported* (credible source, not checked), *guess*.
- **Respect the limits** in `00-context.md`. An idea that breaks a non-goal (AI features, scripting engine, realtime collaboration, offline-first, backend-side orchestration beyond what exists) is not forbidden to mention, but say plainly which rule it breaks and put it last.
- **Never invent**: no made-up users, numbers, quotes or version numbers. "Not found" is a valid answer.
- **Say what would change our minds**: for every recommendation, the cheapest test (an hour or a day) that would prove or kill it.
- **Dates matter**: this is December 2026. Say how old each source is, and flag anything that may have changed.

### Findings format

```
# <brief id> <title>
## Answer in five lines
## What I found (one subsection per question, numbered like the brief)
## Options compared (table: option, what it gives, cost, risk, breaks which rule)
## Recommendation and the cheapest test to prove it
## What I could not find out
## Sources (link, date, what it was used for)
```

Keep it under 1,500 words unless the brief says otherwise. Pictures and tables beat paragraphs.

## The briefs

| Id | Brief | Group |
|:--|:--|:--|
| C1 | `C1-browser-connection-cap.md`: every way past the browser's 6 connections per host | Concurrency |
| C2 | `C2-proxy-and-relay-at-scale.md`: making Postboy's own server relay carry 50 to 200 parallel requests | Concurrency |
| C3 | `C3-race-precision.md`: how race-condition tools make requests land at the same instant | Concurrency |
| C4 | `C4-local-helper-and-agents.md`: the small helper program pattern, and how others secure it | Concurrency |
| C5 | `C5-desktop-sending-engine.md`: sending from the desktop app without the 6 cap, Electron or something else | Concurrency |
| P1 | `P1-postman-missing-value.md`: the most valuable Postman features we still lack | Competition |
| P2 | `P2-similar-projects.md`: other tools, their selling points, what to copy | Competition |
| P3 | `P3-contract-first-tools.md`: tools that check a live API against its OpenAPI contract | Competition |
| P4 | `P4-switcher-friction.md`: why people leave Postman and what makes them stay or return | Competition |
| U1 | `U1-animation-performance.md`: what animates in Postboy and how to make it cheap | UX |
| U2 | `U2-json-response-readability.md`: reading a big response at a glance | UX |
| U3 | `U3-sidebar-tree-navigation.md`: making folder nesting obvious | UX |
| U4 | `U4-run-results-visualization.md`: showing concurrent runs and failures | UX |
| U5 | `U5-accessibility-baseline.md`: a realistic accessibility target for a developer tool | UX |
| S1 | `S1-frontend-stack.md`: should any piece of the frontend stack change | Stack |
| S2 | `S2-app-performance-at-scale.md`: big projects, big responses, startup time | Stack |
| S3 | `S3-security-review.md`: web and desktop security practice checked against ours | Stack |
| W1 | `W1-ai-dev-cycle-gates.md`: how others keep an autonomous AI-built codebase honest | Workflow |

Suggested order if usage is limited: **C1, C5, P1, P2, U1, U2**, then the rest.
