#!/bin/bash
# Usage: ./run-browsers.sh <command that loads https://192.0.2.2:8443/?auto&engine=...>
cd "$(dirname "$0")"
export PB_CODE_FILE=$PWD/code.txt PB_BRIDGE=1 PB_ORIGINS=https://192.0.2.2:8443 PB_STORE=/tmp/pbstore.json
rm -f code.txt /tmp/pbstore.json
node ../C5-lab/server.js 18080 > /dev/null & T=$!
node helper.mjs > helper.log 2>&1 & H=$!
node pagesrv.mjs > pagesrv.log 2>&1 & P=$!
sleep 1
"$@"
kill $T $H $P 2>/dev/null
