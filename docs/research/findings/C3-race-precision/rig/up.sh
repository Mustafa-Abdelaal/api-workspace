#!/bin/sh
# Start the target inside netns srv (veth pair 10.77.0.1 <-> 10.77.0.2 made by netns.sh).
set -e
RIG="$(cd "$(dirname "$0")" && pwd)"
mkdir -p /tmp/c3
# Self-signed cert for the lab only (not committed).
[ -f "$RIG/cert.pem" ] || openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
  -keyout "$RIG/key.pem" -out "$RIG/cert.pem" -subj "/CN=race.test" \
  -addext "subjectAltName=DNS:race.test,IP:10.77.0.2,IP:127.0.0.1"
sed "s#__RIG__#$RIG#g" "$RIG/nginx.conf" > /tmp/c3/nginx.conf
ip netns exec srv php-fpm8.3 -y "$RIG/fpm.conf" -R
ip netns exec srv nginx -c /tmp/c3/nginx.conf
