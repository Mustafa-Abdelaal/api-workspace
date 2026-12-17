# U4 lab: what actually happens when Postboy fires N threads, and what a run view could show

Built and run on 2026-12-17 for [U4](../U4-run-results-visualization.md). Everything here is a scratch copy. None of it is Postboy code, and it installs none of the project's packages.

## What it measures

The page `page.html` copies the way Postboy's desktop build sends a Workflow step (`useRunScenarioSuite.ts` and `requestDispatcher.ts` at commit 5f1a302). It takes `performance.now()`, calls `performance.clearResourceTimings()`, then `fetch()`, and matches timing entries exactly as `readDirectTimings` does. It runs inside Electron 45.8.0 (Chromium 156.0.8078.149), the version `package.json` pins.

The target `server.mjs` logs the moment each request reaches the handler and counts how many are inside at once. It also runs a check-then-act "coupon": it reads a flag, waits `hold` ms, then sets the flag, answering 201 if the flag was unset and 409 otherwise. A true race therefore gives many 201s, and a serialized run gives exactly one.

There are five cases (`main.cjs`), each at N = 20 and 50, with K = 5 runs and hold = 150 ms:

| # | Case | Stands for |
|:--|:--|:--|
| 0 | same-origin, HTTP/1.1 | the web build's call to its own relay (a POST), or any same-origin send |
| 1 | same-origin, HTTP/2 | the same with `http2` on (C1) |
| 2 | cross-origin, HTTP/1.1, no Timing-Allow-Origin | the web build sending straight to a local or private API |
| 3 | cross-origin, target sends Timing-Allow-Origin | the same, when the API opts in |
| 4 | cross-origin, TAO added by `session.webRequest.onHeadersReceived` | the desktop build (`electron/main.js` does this) |

Request modes (`MODE`):
- `get`: what Postboy sends today
- `no-store`: the same fetch with `cache: 'no-store'`
- `post`
- `unique-url`

`CC=1` makes the target send Laravel's default `cache-control: no-cache, private`. `AUTH=1` adds a Bearer header.

## Files

- `server.mjs`, `page.html`, `main.cjs`: the lab.
- `results.jsonl`: 100 runs, modes get and no-store.
- `results-summary.md`: the medians, made by `summarize.py`.
- `exploratory/`: single runs for post, unique-url, no-store, and `CC`+`AUTH`.
- `render.html`, `figures.cjs`, `figures/*.png`: the candidate pictures, drawn from real runs.
- `proposal/raceSummary.mjs`: the pure functions a run view would need (peak in flight, send spread, trust level, outcome groups). Its tests are in `proposal/raceSummary.test.mjs`, and one of them checks the page's peak against the target's peak in every lab run.

## Run it

You need Node 22+, Python 3, and an X server or `xvfb-run`. Run as root only with `--no-sandbox`.

```sh
cd docs/research/findings/U4-lab
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 7 -subj /CN=localhost   # not committed
mkdir -p /tmp/u4deps && (cd /tmp/u4deps && npm i electron@45.8.0)       # scratch dir, not the repo
node server.mjs &
E=/tmp/u4deps/node_modules/electron/dist/electron
MODE=get      xvfb-run -a $E --no-sandbox main.cjs | grep '^{' >  results.jsonl
MODE=no-store xvfb-run -a $E --no-sandbox main.cjs | grep '^{' >> results.jsonl
python3 summarize.py results.jsonl > results-summary.md
xvfb-run -a $E --no-sandbox figures.cjs results.jsonl
node --test proposal/raceSummary.test.mjs
```

A full run takes about four minutes. If `npm i electron` leaves no `dist/`, run `node node_modules/electron/install.js` once.

## Limits

- Loopback only: no network delay, no TLS on the cross-origin target.
- One machine.
- Electron's Chromium, not desktop Chrome. Chrome shares the network stack, so the same results are expected there, but that was not run.
- Firefox and Safari were not run.
- The relay leg (the browser to Laravel to the target) was not run end to end. Case 0 measures only the browser to same-origin part of it. C1 and C2 cover the server side.
