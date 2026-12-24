# Summarizes results.jsonl into results-summary.md: per case, mode and N, the median of each metric over K runs.
# Also re-runs Postboy's own serialization heuristic (detectSerializedExecution.ts: Pearson r of
# durationMs against threadIndex > 0.6 with >= 5 threads) on each run's client durations.
# usage: python3 -I summarize.py results.jsonl > results-summary.md
import json, sys, statistics as st
from collections import defaultdict

def pearson(xs, ys):
    n = len(xs); mx = sum(xs) / n; my = sum(ys) / n
    cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    vx = sum((x - mx) ** 2 for x in xs); vy = sum((y - my) ** 2 for y in ys)
    return 0 if vx == 0 or vy == 0 else cov / (vx * vy) ** 0.5

rows = defaultdict(list)
for line in open(sys.argv[1]):
    if not line.startswith('{'): continue
    d = json.loads(line)
    tl = d['timeline']
    durations = [t['done'] - t['fired'] for t in tl]
    d['heuristicFires'] = pearson([t['i'] for t in tl], durations) > 0.6 if len(tl) >= 5 else False
    d['heuristicFiresRelay'] = pearson([t['i'] for t in tl], [t['serverMs'] for t in tl]) > 0.6 if len(tl) >= 5 else False
    rows[(d['case'], d['mode'], d['n'])].append(d)

def med(runs, key):
    vals = [r[key] for r in runs if r[key] is not None]
    return None if not vals else st.median(vals)

def fmt(x, nd=1):
    return '—' if x is None else (f'{x:.{nd}f}' if isinstance(x, float) else str(x))

print('| Case | Request mode | N | Runs | Postboy "spread" today (fire, ms) | Postboy serial warning fires (client durations, direct send) | ... (server durations, relay) | Send spread from Resource Timing (ms) | Peak in flight from Resource Timing | Peak from start/end only | Target saw: arrival spread (ms) | Target saw: peak inside handler | Winners ("exactly one" rule) | Distinct timing entries Postboy matched |')
print('|:--|:--|--:|--:|--:|:--|:--|--:|--:|--:|--:|--:|--:|--:|')
for (case, mode, n), runs in rows.items():
    fires = sum(1 for r in runs if r['heuristicFires'])
    firesR = sum(1 for r in runs if r['heuristicFiresRelay'])
    label = case.replace(' (web build relay call today)', '').replace(' (relay origin with http2 on)', '')
    print(f"| {label} | {mode} | {n} | {len(runs)} | {fmt(med(runs,'fireSpreadMs'))} | {fires} of {len(runs)} | {firesR} of {len(runs)} | "
          f"{fmt(med(runs,'requestStartSpreadMs'))} | {fmt(med(runs,'peakInFlight_requestToResponse'))} | {fmt(med(runs,'peakInFlight_startToEnd'))} | "
          f"{fmt(med(runs,'serverArrivalSpreadMs'))} | {fmt(med(runs,'serverPeakInHandler'))} | {fmt(med(runs,'winners'))} | {fmt(med(runs,'postboyDistinctEntries'))} |")

# Agreement of the page-side numbers with the target's own numbers, over every run where timing was readable.
diffs, peaks_equal, total = [], 0, 0
for runs in rows.values():
    for r in runs:
        if r['requestStartSpreadMs'] is None: continue
        total += 1
        diffs.append(abs(r['requestStartSpreadMs'] - r['serverArrivalSpreadMs']))
        peaks_equal += r['peakInFlight_requestToResponse'] == r['serverPeakInHandler']
print()
print('Mode get = a plain fetch() as Postboy sends today; no-store = the same fetch with cache: \'no-store\'. '
      'The web build\'s relay call is a POST, which the HTTP cache never serializes, so for the relay leg only the no-store rows apply. '
      'The relay column re-runs Postboy\'s heuristic on the target-measured durations, which is what the web build\'s relay hands back.')
print()
print(f'Runs with readable timing: {total}. Page peak-in-flight equal to the target\'s peak: {peaks_equal} of {total}. '
      f'|send spread - arrival spread|: median {st.median(diffs):.2f} ms, max {max(diffs):.2f} ms.')
