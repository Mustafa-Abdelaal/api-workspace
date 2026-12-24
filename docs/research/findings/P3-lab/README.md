# P3 lab: contract tools against one planted-bug API

Built and run on 2026-12-17 for [`../P3-contract-first-tools.md`](../P3-contract-first-tools.md). Postboy code was copied from `main` at the commit in [`postboy/PINNED_COMMIT`](postboy/PINNED_COMMIT).

## What is here

| Path | What it is |
|:--|:--|
| `api/server.mjs` | A small Node API shaped like a Laravel invoice API, with 6 planted bugs (B1 to B6) and 2 correct but tricky answers (B7 integer-backed enum, B8 second `oneOf` branch). The list is at the top of the file. |
| `spec/v1.yaml` | The OpenAPI 3.1 contract the API claims to follow. |
| `spec/v2.yaml` | The "next deploy": 10 planted contract changes (7 breaking, 3 additive). |
| `spec/gaps.yaml` | Probes for importer gaps: Scramble's `x-enumDescriptions` map, 3.0 vs 3.1 nullable, mixed types, `oneOf` with discriminator, maps, `readOnly`, 3.1 `examples`. |
| `postboy/map.php` | Runs Postboy's real `OpenApiMapper` (from `backend/app`) on a spec and prints the mapped plan as JSON. |
| `postboy/driftValidator.ts`, `responseContract.ts` | Postboy's own drift code, copied unchanged from `frontend/src/lib`. |
| `postboy/run-drift.ts` | Feeds live responses through Postboy's drift check, using the real mapper's fields. |
| `postboy/driftValidator.patched.ts`, `run-drift-patched.ts` | The same with two changes: integer enum values compare as strings, and an `undocumented` kind for keys the contract lacks. |
| `postboy/bad-inputs.ts` | Prototype of a fixed "Try bad inputs" list built only from stored request fields. No randomness. |
| `postboy/classify.ts` | Prototype of "this deploy changed the contract: N breaking, M to check, K additive", run on two mapped plans. Rule ids borrow oasdiff's names. |
| `results/` | Every output quoted in the report. |
| `scripts/run-all.sh` | Reruns everything. |

## Rerun

```
pip install schemathesis==4.36.3
go install github.com/oasdiff/oasdiff@v1.46.0
npm i -g @stoplight/spectral-cli@6.17.1 @stoplight/prism-cli@5.14.2
cd docs/research/findings/P3-lab
BACKEND=../../../../backend bash scripts/run-all.sh
```

Needs node 22 or later (for `--experimental-strip-types`), PHP 8.3 and python3 with PyYAML (`map.php` uses it to read YAML). `map.php` shims `Illuminate\Support\Str`, which the mapper only uses to name endpoints, so no `composer install` is needed. Ports 8080 (API) and 4010 (Prism proxy) must be free.

## What each planted bug was caught by

| Bug | oasdiff | Schemathesis default | Schemathesis coverage phase | Prism proxy | Spectral | Postboy drift today | Bad-inputs prototype |
|:--|:--|:--|:--|:--|:--|:--|:--|
| B1 missing `customer_id` gives 500 | n/a | yes | yes | not sent | no | n/a | yes |
| B2 `customer_id` "abc" gives 500 | n/a | no (stops at first failure) | yes | not sent | no | n/a | yes |
| B3 `amount` -1 accepted | n/a | no | yes | yes (request) | no | n/a | yes |
| B4 undocumented `internal_note` | n/a | no | no | no | no | no | patched only |
| B5 `paid_at` null on id 13 | n/a | no (data dependent) | no | yes | no | yes | n/a |
| B6 `per_page=0` gives 500 | n/a | yes | yes | yes (request) | no | n/a | no (query params not in prototype) |
| B7 integer enum (correct) | n/a | no false alarm | no false alarm | no false alarm | n/a | **false alarm** | n/a |
| B8 second `oneOf` branch (correct) | n/a | no false alarm | no false alarm | no false alarm | n/a | **false alarm** | n/a |
| 10 contract changes v1 to v2 | 11 ERR + 5 INFO, all found | n/a | n/a | n/a | n/a | n/a | `classify.ts`: all 10 found |

"n/a" means the tool does not look at that kind of problem. "not sent" means that request was not sent through the Prism proxy in this lab.
