#!/bin/bash
# Holds relays in one PHP-FPM pool and times an ordinary API call meanwhile.
#   $1 = port of the pool that carries the held relays, $2 = port the ordinary call goes to, $3 = how many held
for i in $(seq 1 $3); do curl -sk -o /dev/null "https://127.0.0.1:$1/relay.php?b=hold&u=https%3A%2F%2F127.0.0.1%3A9443%2Frace%3Fhold%3D5000" & done
sleep 0.5
curl -sk -o /dev/null -w "ordinary call answered in %{time_total}s\n" "https://127.0.0.1:$2/ping.php"
wait
