# P4 lab: how five tools import the same Postman collection

Scratch lab behind question 3 of [P4-switcher-friction.md](../P4-switcher-friction.md). One synthetic
Postman v2.1 collection and one environment, built to hit the 25 cases that break importers, run
through Bruno's and Postboy's real import code and traced by hand through Yaak, Insomnia and
Hoppscotch. Built 2026-12-17.

## Files

| Path | What it is |
|---|---|
| `fixtures/orders.postman_collection.json` | "Orders API (P4 import fixture)": 3 top folders, a 3-level nest, 14 requests, every auth type in the checklist, scripts at collection, folder and request level, examples, dynamic variables |
| `fixtures/staging.postman_environment.json` | "Staging": plain values, five `secret` values, one disabled value |
| `fixtures/CHECKLIST.md` | The 25 rows to score an importer against |
| `runners/validate.cjs` | Parses the fixture with Postman's own SDK (`postman-collection` 5.3.1) to prove it is a valid collection: 14 requests, 4 collection variables, each request's effective auth resolved as Postman would |
| `runners/bruno.cjs` | Runs `@usebruno/converters` 0.26.0 (`postmanToBruno`, `postmanToBrunoEnvironment`) |
| `runners/postboy-entry.ts`, `runners/build-postboy.mjs` | Bundles Postboy's own `buildImportPlan` and `planPlaceholderNames` from `frontend/src/lib/importPostman.ts` with esbuild, network modules stubbed, and runs them |
| `results/bruno-collection.json`, `results/bruno-environment.json`, `results/bruno-console.json` | Bruno's output and its console warnings (none) |
| `results/postboy-plan.json` | Postboy's import plan, including the 20 "What changes" entries the preview shows |
| `results/traced-yaak-insomnia-hoppscotch.md` | The three importers read in source at pinned commits, with file and line for each finding |

## How to re-run

The runners take the package folders as arguments, so nothing is installed in the repo.

```
# Postman SDK check and Bruno (any scratch folder)
npm install --prefix /tmp/p4vendor postman-collection@5.3.1 @usebruno/converters@0.26.0
node runners/validate.cjs /tmp/p4vendor/node_modules fixtures
node runners/bruno.cjs   /tmp/p4vendor/node_modules fixtures results

# Postboy (needs esbuild in a scratch folder; reads the repo's frontend/src)
npm install --prefix /tmp/p4tools esbuild@0.27.7
node runners/build-postboy.mjs /tmp/p4tools ../../../../frontend/src runners/postboy-entry.ts /tmp/p4tools/postboy-run.mjs
node /tmp/p4tools/postboy-run.mjs fixtures results
```

## What it showed (2026-12-17)

- **Bruno 0.26.0 (run):** every case mapped. Scripts were translated from `pm.` to `bru.` (16 uses, 0 left untranslated), both examples kept, OAuth2 kept with credentials in the Basic header, secret flags and the disabled variable kept. No warnings.
- **Postboy (run, planner only):** 5 folders, 14 endpoints, 3 examples, 13 variables, 20 "What changes" lines (dropped scripts, descriptions, GraphQL; token scripts turned into Extractions rules; HEAD and PURGE to GET; Digest to Inherit from Project; folder auth copied onto 4 requests). **Not in the report:** the two disabled variables are left out, the binary body keeps only the file name, `baseUrl` is renamed `apiHost`, and `{{$guid}}` / `{{$isoTimestamp}}` are declared as empty variables (`planPlaceholderNames` lists them), so Create order would send an empty `Idempotency-Key`. Postboy then shows its amber "Send used an empty value" note after the send (`EmptyVariablesNote.tsx`).
- **Yaak, Insomnia, Hoppscotch (traced, not run):** see `results/traced-yaak-insomnia-hoppscotch.md`. None of the three gives a per-item report of what was dropped; Hoppscotch's summary counts only request-level scripts.

## Limits

- One synthetic collection. Real exports carry things this one doesn't (very large bodies, v2.0 format, OAuth2 auth-code flows, vault references).
- Postboy's planner was run, not the full import into a server; the four silent gaps above are read from the plan and from `executeImport` in source.
- Running the Yaak importer was not allowed in the scratch box, so Yaak, Insomnia and Hoppscotch are traced, not run.
- Apidog is closed source and was not tested.
