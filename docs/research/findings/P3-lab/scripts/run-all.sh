#!/usr/bin/env bash
# Reruns every check in the P3 lab. Run from the lab folder (P3-lab/).
# Needs: node 22+, php 8.3+ with python3 + PyYAML (map.php converts YAML), and the tools below.
#   pip install schemathesis==4.36.3
#   go install github.com/oasdiff/oasdiff@v1.46.0
#   npm i -g @stoplight/spectral-cli@6.17.1 @stoplight/prism-cli@5.14.2   (prism and spectral on PATH)
# BACKEND points at Postboy's backend/ folder (the repo's own, at the commit in postboy/PINNED_COMMIT).
set -euo pipefail
BACKEND=${BACKEND:-../../../../backend}
mkdir -p results

node api/server.mjs 8080 > results/server.log 2>&1 & API=$!
prism proxy spec/v1.yaml http://127.0.0.1:8080 --errors=false > results/prism.log 2>&1 & PRISM=$!
trap 'kill $API $PRISM 2>/dev/null' EXIT
sleep 4

# 1. Spec diff (deploy-time breaking change detection)
oasdiff breaking spec/v1.yaml spec/v2.yaml > results/oasdiff-breaking.txt || true
oasdiff changelog spec/v1.yaml spec/v2.yaml > results/oasdiff-changelog.txt || true
oasdiff changelog -f json spec/v1.yaml spec/v2.yaml > results/oasdiff-changelog.json || true
oasdiff changelog -f markdown spec/v1.yaml spec/v2.yaml > results/oasdiff-changelog.md || true
oasdiff breaking -f githubactions spec/v1.yaml spec/v2.yaml > results/oasdiff-githubactions.txt || true

# 2. Live API against the contract
st run spec/v1.yaml --url http://127.0.0.1:8080 --seed 1 --report junit,json \
  --report-dir results/schemathesis-full > results/schemathesis-full.txt || true
st run spec/v1.yaml --url http://127.0.0.1:8080 --phases coverage --continue-on-failure \
  --report vcr,json --report-dir results/schemathesis-coverage > results/schemathesis-coverage.txt || true
for u in "/api/v1/invoices/13" "/api/v1/customers?per_page=0" "/api/v1/payments/1" "/api/v1/invoices/5"; do
  echo "GET $u"; curl -s -D - -o /dev/null "http://127.0.0.1:4010$u" | grep -i "sl-violations\|^HTTP" || true; done > results/prism-headers.txt
{ echo "POST /api/v1/invoices amount -1"; curl -s -D - -o /dev/null -X POST -H 'content-type: application/json' \
  -d '{"customer_id":1,"amount":-1,"currency":"EGP"}' http://127.0.0.1:4010/api/v1/invoices | grep -i "sl-violations\|^HTTP" || true; } >> results/prism-headers.txt
spectral lint spec/v1.yaml --ruleset spec/.spectral.yaml > results/spectral-v1.txt || true

# 3. Postboy's own code: real mapper, real drift validator, and the three prototypes
for s in v1 v2 gaps; do php postboy/map.php "$BACKEND" spec/$s.yaml > postboy/mapped-$s.json; done
(cd postboy && node --experimental-strip-types run-drift.ts mapped-v1.json) > results/postboy-drift.txt
(cd postboy && node --experimental-strip-types run-drift-patched.ts mapped-v1.json) > results/postboy-drift-patched.txt
(cd postboy && node --experimental-strip-types bad-inputs.ts mapped-v1.json) > results/postboy-bad-inputs.txt
(cd postboy && node --experimental-strip-types classify.ts mapped-v1.json mapped-v2.json) > results/postboy-classify.txt
