#!/usr/bin/env python3
"""Summarises results.jsonl: per sender, profile and N, the median and p95 (across runs) of the
arrival spread at the target, the share of runs where every request arrived, and median wall time."""
import json, sys, statistics
from collections import defaultdict
rows = defaultdict(list)
for l in open(sys.argv[1]):
    d = json.loads(l)
    rows[(d['profile'], d['n'], d['method'])].append(d)
def pct(xs, p):
    xs = sorted(xs); k = max(0, min(len(xs) - 1, round(p / 100 * (len(xs) - 1)))); return xs[k]
print('| profile | N | sender | runs | all arrived | spread p50 ms | spread p95 ms | middle-90% spread p50 ms | conns | wall p50 ms |')
print('|:--|--:|:--|--:|--:|--:|--:|--:|--:|--:|')
for (prof, n, m), ds in sorted(rows.items(), key=lambda kv: (kv[0][0], kv[0][1])):
    ok = [d for d in ds if d['target'].get('n') == n]
    sp = [d['target']['spread_done_ms'] for d in ok]
    sp90 = [d['target']['spread_done_p90_ms'] for d in ok]
    wall = [d['sender'].get('wall_ms') for d in ds if d['sender'].get('wall_ms')]
    conns = statistics.median([d['target'].get('conns', 0) for d in ok]) if ok else 0
    if not sp:
        print(f'| {prof} | {n} | {m} | {len(ds)} | 0 | - | - | - | - | - |'); continue
    print(f'| {prof} | {n} | {m} | {len(ds)} | {len(ok)} | {statistics.median(sp):.1f} | {pct(sp,95):.1f} | {statistics.median(sp90):.1f} | {conns:.0f} | {statistics.median(wall):.0f} |')
