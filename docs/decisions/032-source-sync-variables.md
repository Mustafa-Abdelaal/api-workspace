# ADR 032 — Source Sync: Every `{{name}}` Becomes an Environment Variable

**Status:** Accepted (asked by the user 2026-10-05). Amends ADR 028 §4 (a server variable no longer becomes a project variable) and ADR 031 §5 (an import now seeds per environment).
**Date:** 2026-10-05
**Phase:** 8 (Track F)

---

## Context

The OpenAPI importer (ADR 028) turns a server variable such as `{tenant}` into `{{tenant}}` in endpoint paths and the Base URL, and creates a **project variable** from its default. Other `{{name}}` placeholders the import writes into the project — an example such as `{{token}}` that lands in a query-param value or a request body — get no variable at all, so the user finds them unresolved on the first Send.

The user asked (2026-10-05) for the import to find every `{{…}}` it writes and create it as a variable of the project, mirrored in every environment. Environment variables already keep one key set across a project's environments (`EnvironmentVariableService::propagateKeyToSiblings`, `EnvironmentService::seedVariableKeysFromSiblings`); values stay per environment.

## Decision

1. **What counts.** `ImportPlan::variables()` collects every `{{name}}` (whitespace inside the braces trimmed; a blank name is ignored) in the plan's Base URL and in every planned endpoint's path, query-param values and body, plus every server variable. It reads the whole document, not only what this import writes: a body is written only when an endpoint is created and existing query rows are kept, but their placeholders still count. A server variable maps to its `default`; any other name to an empty value. `baseUrl` is left out (reserved for the Base URL since 2026-09-12), and so is a name longer than the 255-character key column.
2. **Where it goes.** Each name is added as an **environment variable to every environment** of the project that doesn't have it yet. Nothing is overwritten: an environment that already has the key keeps its value. Lookups follow the case-insensitive collation; a key some environment already has in another casing is added in that casing, so the key set stays identical (`{{…}}` resolves case-sensitively in the client).
3. **Project variables win.** A name the project already has as a **project variable** gets no environment variable: an empty environment value would shadow it (Environment ranks above Project in the resolver). This keeps projects that ADR 028 already seeded (`tenant` as a project variable) as they are.
4. **No environments.** A project with no environment (all deleted) gets a project variable instead, so the name still resolves to something the user can edit.
5. **When.** Like the Base URL seed, this runs on every import — push and file import, applied or unchanged — inside the import's transaction; a dry run keeps nothing. A variable the user deletes comes back on the next import whose document still has its placeholder, even if the endpoint that used it was edited by hand, the same as ADR 028's project variable did.

## Consequences

- A new project imported from a file gets `development` and `production` with the spec's variables already declared.
- A push that creates its environment (ADR 031 §1) creates it with its siblings' keys, then the import adds the plan's names to every environment.
- **An empty value counts as set.** The client resolves an environment variable with no value to `''`, so an imported name stops being an unresolved `{{…}}` (Send no longer blocks on it) and shadows a **Global** variable of the same name, which the import can't see (the push has no user). The user fills the value in per environment, or deletes the key to fall back to their Global. Accepted: the user asked for every placeholder to be declared in every environment.
- No API or UI change: the file import already refetches everything it may have touched, and the Variables panel lists the new keys.

## Amendment — Postman import (2026-10-13)

The user asked (2026-10-13) for every import, the Postman collection import included, to declare every `{{name}}` its endpoints use as a variable with no value. The Postman import runs in the client (`lib/importPostman.ts`), so it applies this ADR's rules there instead of on the server: it scans what it writes (each endpoint's path, query-param, header and path-param values, body — an urlencoded one decoded — and auth fields, plus a new project's Base URL and Default Auth; header and query-param *names* and examples are not resolved, so they aren't scanned), and adds each name with no value to the first environment that lacks it, which the server copies into every sibling that lacks it (`EnvironmentVariableService::propagateKeyToSiblings`). §2–§4 hold as written: nothing is overwritten, an existing spelling in another casing is kept, a project variable wins (the collection's own variables import as project variables, so those names are skipped), and a project without environments gets project variables. One difference: the Postman import has a user, so a name that is one of the importing user's **Global** variables is skipped too — an empty value would shadow the Global their requests already resolve through, which the push could not know. The done screen counts the names it added under **Variables to fill in**.
