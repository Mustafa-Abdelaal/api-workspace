# P2 lab: export diffs, contract checks, runner timing

Run 2026-12-17 on Linux, Node 22.23, git 2.x. Everything here is a scratch rig; nothing touches Postboy's code. Findings: [`../P2-similar-projects.md`](../P2-similar-projects.md).

## 1. `export-diff/`: how Postboy's export behaves in git

`gen.mjs` builds one synthetic project (12 folders × 10 endpoints, request bodies, one saved example each) and writes it twice:

- `postman/collection.json`: the shape `frontend/src/lib/exportPostman.ts` writes (Postman v2.1, `JSON.stringify(data, null, 2)`, bodies and example bodies as JSON strings).
- `files/<folder>/<slug>.<id>.yaml`: one YAML file per endpoint, bodies as nested YAML.

`run.sh` commits the base project in a throwaway repo, applies each change, and records `git diff --numstat` (with rename detection for the YAML files) and whether two concurrent branches merge. Run: `./run.sh` (needs node and git). Output: `results.txt`; `diff-s1-*.txt` and `diff-s2-*.txt` are the actual diffs for a renamed body field and a moved endpoint.

| Scenario | Postman JSON | YAML per endpoint |
|:--|:--|:--|
| s1 rename one body field | 1+/1- (one 216-character escaped line) | 1+/1- in 1 file |
| s2 move an endpoint to another folder | 45+/45- | 1+/1- in 1 renamed file |
| s4 example gains a field | 1+/1- (335-character line) | 1+/0- |
| s5 swap two endpoints' order | 8+/8- | 2+/2- in 2 files |
| two branches each add an endpoint to one folder | merge conflict | clean merge |

Limits: synthetic data, a minimal YAML writer (no anchors, no multi-line strings), one project size. The point is the shape of the diffs, not the exact counts.

## 2. `contract-and-runner/`: what Step CI checks, and how Bruno's runner sends

`target.mjs` is a local server on 127.0.0.1:18080:

- `/orders/1` drifts from `openapi.yaml` three ways: `total` is a string, `currency` is missing, an extra field appears.
- `/orders/2` matches except for one extra field.
- `/slow/<n>` waits 300 ms and logs when each request arrived.

Tools: `stepci@2.8.2` and `@usebruno/cli@4.4.0`, installed from npm into a scratch folder (`STEPCI_DISABLE_ANALYTICS=1` set).

| Check | Result | File |
|:--|:--|:--|
| Step CI `schema` with `$ref: openapi.yaml#/components/schemas/Order` on `/orders/1` | Fails with one line, "✕ JSON Schema", plus the expected schema and the body; no field named | `contract-out.txt` |
| Same check on `/orders/2` (only an extra field) | **Passes** | `contract-extra-out.txt` |
| Step CI, 6 tests to `/slow/n` | All 6 arrived within 0.7 ms (tests run concurrently by default) | `arrivals-stepci.log` |
| `bru run` on `bruno-coll/` (6 requests) | Arrived 0, 314, 619, 927, 1234, 1539 ms: one after another | `arrivals-bruno.log` |

Step CI sending six tests at once is not a race assertion: it has no rule across the six results. Postboy's own drift check was read, not run: `frontend/src/lib/driftValidator.ts` reports `missing_required`, `type_mismatch`, `nullable_violation`, `enum_breach` and `not_an_object` per field, and has no kind for an undeclared field.

To repeat: `node target.mjs <logfile> &`, then `npx stepci run <workflow>.yml` or `cd bruno-coll && npx bru run .`.

## 3. `notes/`: the per-tool evidence

Four notes files written by parallel research passes on 2026-12-17, one section per tool, every fact labelled verified, reported or guess, each with its source list. "(lab clone)" means a shallow read-only clone of the tool's public repo; nothing from those clones was built or run. Star counts in the notes are GitHub page snapshots (dates given), because the GitHub API was not reachable from the lab.

- `groupA.md`: Bruno, Hoppscotch, Yaak, Insomnia, Voiden, other git-native clients.
- `groupB.md`: HTTPie, Thunder Client, Requestly, Kreya, Apidog.
- `groupC.md`: Posting, ATAC, Hurl, Step CI, Slumber, the `.http` file family.
- `groupD.md`: Scalar, Stoplight, RapidAPI for Mac (Paw), Firecamp, Restfox, newcomers; pricing and licence history; what users say they expect.
