# P1 lab: a headless Workflow runner built from Postboy's own code

Run on 2026-12-17 in a scratch Linux container, Node 22.23.5, esbuild 0.25.12. It backs the CLI verdict in [`../P1-postman-missing-value.md`](../P1-postman-missing-value.md), question 4.

## What it tests

Can a command-line runner reuse the app's own request building, assertions, extraction, outcome and JUnit export without copying them? Can it fire a 50-thread step all at once? Can CI read the result from the exit code and a JUnit file?

## Files

| File | What it is |
|:--|:--|
| `cli.ts` | The runner, 83 lines. It imports `buildExecutionRequest`, `evaluatePerThreadAssertions`, `evaluateBatchAssertions`, `mergeThreadVariables`, `computeRunOutcome`, `scenarioRunJUnitXml` and `scenarioRunExportJson` straight from `frontend/src/lib`. Flags: `--workflow`, `--env`, `--env-var k=v`, `POSTBOY_VAR_*`, `--junit`, `--json`, `--bail true`. "Fired within" is the gap between the first and last `fetch` call in the client, not what the target saw. |
| `react-stub.mjs` | `lib/multipartFiles.ts` imports `useSyncExternalStore` from React for its UI hook. The runner never calls it, so the bundle points `react` at this stub. |
| `server.mjs` | A toy target on `127.0.0.1:8787`. `POST /login` returns a token. `POST /coupons/WELCOME/redeem` has a read-then-write gap in `MODE=buggy` and is atomic in `MODE=fixed`. `/stats` reports the peak number of requests in flight. |
| `workflow.json` | A two-step Workflow in the app's `ScenarioSuite` shape: log in and extract `data.token`, then redeem with 50 threads and the batch rules "exactly one 200, exactly 49 × 409". |
| `env.json` | The environment: base URL, email, password. |
| `results-*.xml`, `results-*.json` | JUnit and JSON written by the app's own exporters. The token reads `[redacted]` in both. |

## How to rebuild

```sh
npm i esbuild@0.25.12          # in this folder only; the repo's own packages were not installed
SRC=../../../../frontend/src
npx esbuild cli.ts --bundle --platform=node --format=esm --target=node22 \
  --alias:@=$SRC --alias:react=./react-stub.mjs --outfile=dist/postboy-run.mjs
MODE=buggy node server.mjs &   # then MODE=fixed
node dist/postboy-run.mjs --workflow workflow.json --env env.json --junit out.xml --json out.json; echo $?
```

The bundle is 41,466 bytes and has no npm dependencies at run time: the imported `lib` files use none apart from the React hook above.

## Results

| Run | Output | Exit | Peak in flight |
|:--|:--|:-:|:-:|
| `MODE=buggy` | `✗ Redeem … [50 thread(s), fired within 15.3 ms] 50×200`, "Expected exactly 1 response with status 200, got 50" | 1 | 50 |
| `MODE=fixed` | `✓ Redeem … [50 thread(s), fired within 12.5 ms] 1×200 49×409`, outcome `passed` | 0 | 2 * |
| `email` missing from the environment | `✗ Log in: unresolved email`, outcome `run_error` | 3 | – |
| Server stopped | Log in gets status 0, then `unresolved token`, outcome `run_error` | 3 | – |
| `POSTBOY_VAR_email=other@x.io` | Override used; passed | 0 | – |
| No arguments | Usage line | 2 | – |

\* In fixed mode the 49 losing requests answer at once, so fewer overlap. The buggy run is the one that shows the cap: all 50 were open together, so Node's `fetch` has no 6-per-host limit. A whole buggy run took 0.42 s wall time.

## What it does not show

- Login Token Automation, auth areas, project default headers and Form-data files are not wired in. In the app they live in React hooks (`hooks/useRunScenarioSuite.ts`, 821 lines), which would need to move into a plain module first.
- It reads a Workflow from a file. Fetching it from `GET /api/projects/{p}/scenario-suites/{suite}` and posting the run to `POST /api/scenario-suites/{suite}/runs` was not tried against a real Postboy server.
- It uses Node's `fetch`. It does not try the hold-back-the-last-byte release that C3 measured.
