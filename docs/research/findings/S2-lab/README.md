# S2 lab

Scratch benchmarks behind `../S2-app-performance-at-scale.md`. None of this is wired into the app, its
scripts or CI. Numbers in `results/` came from one run on 2026-12-17: a 4-core Linux VM, Node 22.23,
PHP 8.3.6 CLI, headless Chromium 158 (puppeteer-core 26.3.0 with @sparticuz/chromium 158.0.1).

They measure the browser's and PHP's own costs with plain DOM and synthetic data shaped like Postboy's.
React's own render cost, the real network and the real database come on top, so treat every number as
a floor, not a user timing.

## Run it

```bash
cd docs/research/findings/S2-lab
npm install                         # puppeteer-core and a Chromium build, into this folder only
node tree-rows.mjs                  # sidebar rows: 100 / 1,000 / 5,000, with and without content-visibility
node big-response.mjs               # a 5 MB and a 50 MB JSON body through the steps the app runs on it
node endpoint-list-payload.mjs      # endpoint-list bytes (raw, gzip, brotli) and parse time
php -d memory_limit=2G php-json.php # contract decode for source-environments, and a 200-thread run's JSON
node check-bundle-size.mjs ../../../../frontend/dist 360   # the draft regression guard (needs a built frontend)
```

Set `CHROME_PATH` to use a local Chrome instead of the downloaded build.

## Files

| File | What it copies from the app |
|---|---|
| `tree-rows.mjs` | One `EndpointRow.tsx` row as about 30 plain elements: grip icon, method badge, treeitem button, hover buttons |
| `big-response.mjs` | Fetch as text, `TextEncoder` byte count (`ResponseBodyView.tsx`), `JSON.parse`, pretty print, line split, token count, one `<pre>` layout, five mask passes (`scenarioRunRedaction.ts`), the history POST body, the journal's localStorage write (`journalStore.ts`) |
| `endpoint-list-payload.mjs` | `EndpointResource` field names with modest made-up values, against a sidebar-only shape |
| `php-json.php` | `ImportPlan::contract()` shape decoded once per environment as `listForProject` does, and a `StoreScenarioRunRequest` run with 200 threads |
| `check-bundle-size.mjs` | Draft guard: gzip size of what `index.html` loads up front, against a budget |
| `results/*.jsonl` | The numbers quoted in the report |
