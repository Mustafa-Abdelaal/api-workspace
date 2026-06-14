#!/bin/sh
set -e

# Render injects PORT; fall back to 10000 for local testing
PORT=${PORT:-10000}
export PORT

# Inject PORT into nginx config
envsubst '$PORT' < /etc/nginx/nginx.conf.template > /etc/nginx/nginx.conf

cd /var/www/html

# Artisan bootstrap
php artisan storage:link --force 2>/dev/null || true
php artisan migrate --force
php artisan config:cache
php artisan route:cache
php artisan view:cache

exec supervisord -c /etc/supervisord.conf
