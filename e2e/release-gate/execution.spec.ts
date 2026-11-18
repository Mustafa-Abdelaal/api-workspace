/**
 * Release-gate: Request execution routing.
 *
 * DOD coverage:
 *   - Proxied-Execution Routing: the browser build has no CORS escape hatch, so
 *     execution always relays through the single sanctioned POST
 *     /api/proxy/dispatch endpoint (docs/rules/architecture.md — Phase 5.8),
 *     carrying the fully-resolved target URL — never through any other
 *     Laravel endpoint, and never left unresolved. Verified via network
 *     interception of the dispatch request itself (see helpers/workspace.ts).
 *   - All five HTTP methods execute and show a response.
 *   - Custom headers and body are included in the dispatched request.
 */

import { test, expect } from './fixtures/test';
import { createEndpoint } from './helpers/api-client';
import {
  expandProject,
  openEndpoint,
  openHeadersTab,
  openBodyTab,
  isApiRequest,
  isDispatchRequest,
  isHistoryRecordRequest,
} from './helpers/workspace';

const HTTPBIN = 'https://httpbin.org';

// ── Helper: collect and assert routing ───────────────────────────────────────

interface RequestTrace {
  url: string;
  method: string;
  dispatchedUrl: string | null;
}

function collectRequests(page: import('@playwright/test').Page): RequestTrace[] {
  const requests: RequestTrace[] = [];
  page.on('request', (req) => {
    let dispatchedUrl: string | null = null;
    if (req.method() === 'POST' && isDispatchRequest(req.url())) {
      try {
        dispatchedUrl = (req.postDataJSON() as { url?: string } | null)?.url ?? null;
      } catch {
        // Non-JSON body — not a dispatch payload.
      }
    }
    requests.push({ url: req.url(), method: req.method(), dispatchedUrl });
  });
  return requests;
}

function assertProxiedFlight(requests: RequestTrace[], expectedHost: string) {
  // The sanctioned relay must have carried a fully-resolved URL to the expected host.
  const dispatchedUrls = requests.map((r) => r.dispatchedUrl).filter((u): u is string => u != null);
  expect(
    dispatchedUrls.some((u) => u.includes(expectedHost)),
    `No proxy dispatch carried a URL to ${expectedHost}. Dispatched URLs: ${dispatchedUrls.join(', ')}`,
  ).toBeTruthy();

  // No OTHER Laravel endpoint may carry execution traffic — only the relay is sanctioned.
  const otherLaravelExecutionReqs = requests.filter(
    (r) =>
      isApiRequest(r.url) &&
      !isDispatchRequest(r.url) &&
      !isHistoryRecordRequest(r.method, r.url) &&
      r.method !== 'GET',
  );
  expect(
    otherLaravelExecutionReqs,
    `Execution leaked through a non-relay Laravel endpoint: ${otherLaravelExecutionReqs.map((r) => `${r.method} ${r.url}`).join(', ')}`,
  ).toHaveLength(0);
}

// ── GET ───────────────────────────────────────────────────────────────────────

test('GET request executes and shows 200 response', async ({
  endpointPage: page,
  project,
  endpoint,
}) => {
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, endpoint.method, endpoint.path);

  await page.getByRole('button', { name: 'Send request' }).click();

  const statusLabel = page.getByLabel('Response status code');
  await statusLabel.waitFor({ state: 'visible', timeout: 40_000 });
  await expect(statusLabel).toContainText('200');

  assertProxiedFlight(requests, 'httpbin.org');
});

test('response tree grows when the divider is dragged up', async ({
  endpointPage: page,
  project,
  endpoint,
}) => {
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, endpoint.method, endpoint.path);

  await page.getByRole('button', { name: 'Send request' }).click();

  const statusLabel = page.getByLabel('Response status code');
  await statusLabel.waitFor({ state: 'visible', timeout: 40_000 });
  await expect(statusLabel).toContainText('200');

  assertProxiedFlight(requests, 'httpbin.org');

  // Drag the divider up to make the response area taller
  const divider = page.getByTitle('Drag to resize · Double-click to reset', { exact: true });
  const dividerBox = await divider.boundingBox();
  expect(dividerBox).not.toBeNull();

  const responseTree = page.getByLabel('Response tree');
  await responseTree.waitFor({ state: 'visible', timeout: 10_000 });
  const treeBefore = await responseTree.boundingBox();
  expect(treeBefore).not.toBeNull();

  if (dividerBox) {
    await page.mouse.move(dividerBox.x + dividerBox.width / 2, dividerBox.y + dividerBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(dividerBox.x + dividerBox.width / 2, 140, { steps: 10 });
    await page.mouse.up();
  }

  const treeAfter = await responseTree.boundingBox();
  expect(treeAfter).not.toBeNull();

  // (a) the tree grew taller after dragging the divider up
  expect(treeAfter!.height).toBeGreaterThan(treeBefore!.height);

  // (b) the tree's bottom edge is within a few px of the Response pane's bottom edge
  const pane = page.locator('.flex-1.flex.flex-col.overflow-hidden.border-t.border-border').filter({ has: page.getByText('Response', { exact: true }) });
  const paneBox = await pane.boundingBox();
  expect(paneBox).not.toBeNull();
  const treeBottom = treeAfter!.y + treeAfter!.height;
  const paneBottom = paneBox!.y + paneBox!.height;
  expect(treeBottom).toBeGreaterThanOrEqual(paneBottom - 8);
});

// ── POST ──────────────────────────────────────────────────────────────────────

test('POST request with body executes and shows 200 response', async ({
  postEndpointPage: page,
  project,
  postEndpoint,
}) => {
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, postEndpoint.method, postEndpoint.path);

  await openBodyTab(page);
  const bodyTextarea = page.getByLabel('Request body', { exact: true }).first();
  await bodyTextarea.fill('{"test":"release-gate"}');

  await page.getByRole('button', { name: 'Send request' }).click();

  const statusLabel = page.getByLabel('Response status code');
  await statusLabel.waitFor({ state: 'visible', timeout: 40_000 });
  await expect(statusLabel).toContainText('200');

  assertProxiedFlight(requests, 'httpbin.org');
});

// ── PUT ───────────────────────────────────────────────────────────────────────

test('PUT request executes and shows response', async ({ projectPage: page, user, project }) => {
  const ep = await createEndpoint(user.token, project.id, {
    name: 'PUT httpbin',
    method: 'PUT',
    path: `${HTTPBIN}/put`,
  });
  // Reload so TanStack Query picks up the newly created endpoint.
  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();

  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
  await expect(page.getByLabel('Response status code')).toContainText('200');

  assertProxiedFlight(requests, 'httpbin.org');
});

// ── PATCH ─────────────────────────────────────────────────────────────────────

test('PATCH request executes and shows response', async ({ projectPage: page, user, project }) => {
  const ep = await createEndpoint(user.token, project.id, {
    name: 'PATCH httpbin',
    method: 'PATCH',
    path: `${HTTPBIN}/patch`,
  });
  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();

  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
  await expect(page.getByLabel('Response status code')).toContainText('200');

  assertProxiedFlight(requests, 'httpbin.org');
});

// ── DELETE ────────────────────────────────────────────────────────────────────

test('DELETE request executes and shows response', async ({ projectPage: page, user, project }) => {
  const ep = await createEndpoint(user.token, project.id, {
    name: 'DELETE httpbin',
    method: 'DELETE',
    path: `${HTTPBIN}/delete`,
  });
  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();

  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
  await expect(page.getByLabel('Response status code')).toContainText('200');

  assertProxiedFlight(requests, 'httpbin.org');
});

// ── Custom headers ─────────────────────────────────────────────────────────────

test('custom headers are included in the dispatched request', async ({
  projectPage: page,
  user,
  project,
}) => {
  // httpbin /headers echoes request headers back in the response body
  const ep = await createEndpoint(user.token, project.id, {
    name: 'GET headers',
    method: 'GET',
    path: `${HTTPBIN}/headers`,
  });
  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await openHeadersTab(page);
  // Click "+ Add Header" to add a row
  await page.getByRole('button', { name: /add header/i }).click();
  const keyInputs = page.getByPlaceholder('Header name');
  const valInputs = page.getByPlaceholder('Value');
  await keyInputs.last().fill('X-Release-Gate');
  await valInputs.last().fill('verified');

  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

  // httpbin echoes back all request headers in the JSON body
  await expect(page.getByText('X-Release-Gate')).toBeVisible();
});

// ── Routing: only the sanctioned relay, never another Laravel endpoint ────────

test('execution routes only through the sanctioned proxy relay, never another Laravel endpoint', async ({
  endpointPage: page,
  project,
  endpoint,
}) => {
  const otherLaravelExecutionRequests: string[] = [];

  // Capture any non-GET Laravel request that ISN'T the sanctioned proxy relay
  // (data-fetching GETs to /api/ and the post-send History write are expected and excluded).
  page.on('request', (req) => {
    const url = req.url();
    if (
      isApiRequest(url) &&
      !isDispatchRequest(url) &&
      !isHistoryRecordRequest(req.method(), url) &&
      req.method() !== 'GET'
    ) {
      otherLaravelExecutionRequests.push(`${req.method()} ${url}`);
    }
  });

  await expandProject(page, project.name);
  await openEndpoint(page, endpoint.method, endpoint.path);
  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

  expect(
    otherLaravelExecutionRequests,
    `Execution leaked through a non-relay Laravel endpoint:\n${otherLaravelExecutionRequests.join('\n')}`,
  ).toHaveLength(0);
});
