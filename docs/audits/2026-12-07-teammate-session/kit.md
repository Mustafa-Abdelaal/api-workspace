# Teammate session: four everyday jobs, tried cold (`UX-AUDIT-TASKS`)

**Mode:** teammate session (read-only; no product code changed), run with a PMS teammate on the real PMS project in Postboy — nothing the teammate's teammates use may change.
**Scope:** four cold tasks, five minutes each, about 30 minutes in all.
**Files:** this script and note sheet (`kit.md`) · the task bank [task bank](../../../.claude/skills/ux-audit/tasks/task-bank.md) — each task cites its nearest bank job ID · results go to `docs/product/feedback.md`, one row per observation, marked as observed in the teammate session.

> The script and note sheet for a 30-minute session with a PMS teammate.
> Ready to run once the two blanks in "Before you start" are filled.
> Next: read "Before you start", then say the "What to say first" line.

## Before you start

- Fill in the two blanks — the PMS request name and the server name — before the session. Do not invent a route or a server; use the real names from the PMS project.
- Pick a request the teammate has not worked on.
- Use a test server, never production.
- The teammate signs in with their own account.
- Read each **Say** line aloud.
- Do not point or explain; if asked "where is it?", answer "where would you look?".
- When 5 minutes are up on a task, say "let's leave it" and mark the task failed.

## What to say first

"We're testing the app, not you, so there is nothing to get wrong. Think out loud as you go, and if you get stuck say where you would look next. We'll leave each task after five minutes."

## Task 1 — Reading what a call needs and returns

A frontend developer asks what the chosen PMS request needs and what it gives back. The teammate finds out without asking the backend team or reading the code. Nearest bank job: `T-CON-02`.

**Say:** "A frontend developer asks you what ________ needs and what it gives back. Find out and tell them, without asking the backend team or reading the code."

Done when: the answer names the required inputs and the main returned fields, and matches the PMS code.

## Task 2 — Calling another server as yourself

The teammate makes the same call for real on the named server, logged in with their own account. Nothing the teammate's teammates use should change. Nearest bank jobs: `T-VAR-01`, `T-VAR-02`.

**Say:** "Now try it for real on ________, logged in with your own account. Nothing your teammates use should change."

Done when: the call succeeds on that server with the teammate's account, and the owner's own view still shows the team's login and server.

## Task 3 — Handing the call to someone outside the app

Someone who does not use the app wants to repeat the call from their terminal. The teammate gets what they should paste. Nearest bank job: `T-REQ-05`.

**Say:** "Someone who doesn't use this app wants to repeat that call from their terminal. Get what they should paste."

Done when: they hold a command for the same method and address.

## Task 4 — Finding an earlier call

Without sending anything again, the teammate shows what was sent and what the server answered the first time the call was tried. Nearest bank job: `T-HIS-01`.

**Say:** "Without sending anything again, show me what you sent and what the server answered the first time you tried it."

Done when: they show the earlier request and its answer.

If nothing was sent in Tasks 1–2, skip and note it.

## Note sheet

Date: ________
Teammate's role: ________
Do they use Postman? ________
Can they edit the project? ________

### Task 1 notes — Reading what a call needs and returns
Where they looked first: ________
Wrong turns: ________
Their own words: "________"
Minutes: ________
Outcome: [ ] unaided  [ ] detour  [ ] failed  [ ] false done

### Task 2 notes — Calling another server as yourself
Where they looked first: ________
Wrong turns: ________
Their own words: "________"
Minutes: ________
Outcome: [ ] unaided  [ ] detour  [ ] failed  [ ] false done

### Task 3 notes — Handing the call to someone outside the app
Where they looked first: ________
Wrong turns: ________
Their own words: "________"
Minutes: ________
Outcome: [ ] unaided  [ ] detour  [ ] failed  [ ] false done

### Task 4 notes — Finding an earlier call
Where they looked first: ________
Wrong turns: ________
Their own words: "________"
Minutes: ________
Outcome: [ ] unaided  [ ] detour  [ ] failed  [ ] false done

### Closing questions

1. What was hardest?
2. What would you have done in your old tool?
3. Would you use it tomorrow without me?

### Afterwards

Add one row per observation to `docs/product/feedback.md` in its existing table format (`| Date | Area | What the owner said or decided | Outcome |`), marked as observed in the teammate session, with no passwords or tokens and no pasted commands with an Authorization header.
