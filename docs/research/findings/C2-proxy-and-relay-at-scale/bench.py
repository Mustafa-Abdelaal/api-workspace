#!/usr/bin/env python3
"""Runs every sender against the timed target and writes one JSON line per run.
Spread = time between the first and the last request fully arriving at the target (target's clock)."""
import json, os, random, subprocess, sys, time, urllib.request, ssl, statistics

R = int(os.environ.get('RUNS', 12))
NS = [int(x) for x in os.environ.get('NS', '50,100,200').split(',')]
PROFILES = {'lo': 'https://127.0.0.1:9443/race', 'wan': 'https://127.0.0.1:9444/race'}
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE  # lab only
BIN = os.path.dirname(os.path.abspath(__file__))

def get(url):
    return json.loads(urllib.request.urlopen(url, context=ctx, timeout=120).read())

def stats(b):
    return get(f'https://127.0.0.1:9443/stats?b={b}')

def run(method, n, target, b):
    q = f'u={urllib.parse.quote(target)}&b={b}&n={n}'
    if method in ('fpm-today', 'fpm-single'):
        port = 8445 if method == 'fpm-today' else 8443
        t = time.time()
        subprocess.run(['h2load', '-n', str(n), '-c', '1', '-m', str(n), f'https://127.0.0.1:{port}/relay.php?{q}'],
                       capture_output=True, timeout=300)
        return {'wall_ms': (time.time() - t) * 1000}
    if method.startswith('php-'):
        return get(f'https://127.0.0.1:8443/batch.php?{q}&mode={method[4:]}')
    if method.startswith('go-'):
        out = subprocess.run([f'{BIN}/bin/gosend', '-mode', method[3:], '-n', str(n), '-b', b, '-url', target],
                             capture_output=True, text=True, timeout=300).stdout
        return json.loads(out)
    if method == 'node-fresh':
        out = subprocess.run(['node', f'{BIN}/node/nodesend.mjs', target, str(n), b], capture_output=True, text=True,
                             timeout=300, env={**os.environ, 'NODE_TLS_REJECT_UNAUTHORIZED': '0'}).stdout
        return json.loads(out)

import urllib.parse
METHODS = os.environ.get('METHODS', 'fpm-today,fpm-single,php-fresh,php-warm,php-h2,php-h2cold,php-pause,php-lastbyte,go-fresh,go-warm,go-lastbyte,go-h2,node-fresh').split(',')
out = open(sys.argv[1], 'a')
for prof, target in PROFILES.items():
    for n in NS:
        for m in METHODS:
            if m == 'fpm-today' and n != 50:
                continue
            for r in range(R):
                b = f'{m}-{prof}-{n}-{r}-{random.randrange(1<<30)}'
                try:
                    res = run(m, n, target, b)
                except Exception as e:
                    res = {'error': str(e)}
                time.sleep(0.3)
                st = stats(b)
                out.write(json.dumps({'method': m, 'profile': prof, 'n': n, 'run': r, 'sender': res, 'target': st}) + '\n')
                out.flush()
            print(prof, n, m, 'done', flush=True)
