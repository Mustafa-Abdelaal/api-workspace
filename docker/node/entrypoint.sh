#!/bin/sh
# Installs the working directory's npm dependencies into its node_modules volume when package-lock.json
# changed since the last install, then runs the command. Lets a fresh clone run
# `docker compose up frontend` or `docker compose run --rm e2e` with nothing installed on the host.
set -eu

if [ -f package-lock.json ]; then
  want="$(sha1sum package-lock.json | cut -d' ' -f1)"
  have="$(cat node_modules/.lockfile-sha1 2>/dev/null || true)"
  if [ "$want" != "$have" ] || [ ! -d node_modules/.bin ]; then
    echo "docker-entrypoint: installing npm dependencies in $(pwd)"
    # The volume itself can't be removed, so empty it; `npm ci` then installs exactly the lockfile.
    find node_modules -mindepth 1 -delete 2>/dev/null || true
    # shellcheck disable=SC2086
    npm ci --no-audit --no-fund ${NPM_CI_FLAGS:-}
    echo "$want" > node_modules/.lockfile-sha1
  fi
fi

if [ -n "${PLAYWRIGHT_VERSION:-}" ] && [ -f node_modules/@playwright/test/package.json ]; then
  installed="$(node -p "require('./node_modules/@playwright/test/package.json').version")"
  if [ "$installed" != "$PLAYWRIGHT_VERSION" ]; then
    echo "docker-entrypoint: WARNING @playwright/test is $installed but the image has browsers for $PLAYWRIGHT_VERSION." >&2
    echo "docker-entrypoint: rebuild with: PLAYWRIGHT_VERSION=$installed docker compose build e2e" >&2
  fi
fi

exec "$@"
