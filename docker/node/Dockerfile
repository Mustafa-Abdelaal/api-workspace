# Node toolchain for the frontend and the Playwright suites, pinned so every developer runs the same
# versions as CI (cicd/azure/pipeline-templates/node-setup.yml uses Node 22). Built from this folder
# only (context: ./docker/node), so the repository's node_modules never reach the build.
#
#   dev  → Vite dev server, vitest, ESLint, tsc (the `frontend` service)
#   e2e  → dev + Playwright's Chromium and Firefox with their system libraries (the `e2e` service)

FROM node:22-bookworm-slim AS dev

ENV NODE_ENV=development \
    NPM_CONFIG_UPDATE_NOTIFIER=false

COPY entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
    # Mount points for the node_modules volumes: a named volume takes the owner of the directory it
    # is mounted over, so these must belong to the unprivileged `node` user (uid 1000) before use.
    && mkdir -p /workspace/node_modules /workspace/frontend/node_modules \
    && chown -R node:node /workspace

WORKDIR /workspace
USER node
ENTRYPOINT ["docker-entrypoint.sh"]

FROM dev AS e2e

# Keep this equal to @playwright/test in package-lock.json; the entrypoint warns when they differ.
ARG PLAYWRIGHT_VERSION=1.60.0
ENV PLAYWRIGHT_VERSION=${PLAYWRIGHT_VERSION} \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    NPM_CI_FLAGS=--ignore-scripts

USER root
RUN npx --yes playwright@${PLAYWRIGHT_VERSION} install --with-deps chromium firefox \
    && rm -rf /var/lib/apt/lists/* /root/.npm \
    && chmod -R a+rX /ms-playwright
USER node
