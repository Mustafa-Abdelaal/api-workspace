/**
 * Release-gate: Direct request execution.
 *
 * DOD coverage:
 *   - Zero-Leak Execution: requests travel directly to the target domain, never
 *     through localhost:8000 (Laravel). Verified via network interception.
 *   - All five HTTP methods execute and show a response.
 *   - Custom headers and body are included in the dispatched request.
 */

import { test, expect } from './fixtures/test';
import { createEndpoint } from './helpers/api-client';
import { expandProject, openEndpoint, openHeadersTab, openBodyTab } from './helpers/workspace';

const HTTPBIN = 'https://httpbin.org';

// ── Helper: collect and assert routing ───────────────────────────────────────

interface RequestTrace {
  url: string;
  method: string;
}

function collectRequests(page: import('@playwright/test').Page): RequestTrace[] {
  const requests: RequestTrace[] = [];
  page.on('request', (req) => {
    requests.push({ url: req.url(), method: req.method() });
  });
  return requests;
}

function assertDirectFlight(requests: RequestTrace[], expectedHost: string) {
  const externalReqs = requests.filter(
    (r) => !r.url.includes('localhost') && !r.url.includes('127.0.0.1'),
  );
  const laravelReqs = requests.filter(
    (r) => r.url.includes('localhost:8000') && r.url.includes('/api/'),
  );

  // At least one request must go to the expected external host
  expect(
    externalReqs.some((r) => r.url.includes(expectedHost)),
    `No request reached ${expectedHost}. Actual external requests: ${externalReqs.map((r) => r.url).join(', ')}`,
  ).toBeTruthy();

  // Zero requests must route execution through Laravel (/api/ paths that are not auth/data)
  // We only care about execution — filter out TanStack Query data fetches (GET /api/*)
  const laravelExecutionReqs = laravelReqs.filter((r) => r.method !== 'GET');
  expect(
    laravelExecutionReqs,
    `Request was routed through Laravel: ${laravelExecutionReqs.map((r) => `${r.method} ${r.url}`).join(', ')}`,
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

  assertDirectFlight(requests, 'httpbin.org');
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
  const bodyTextarea = page.getByLabel('Request body').first();
  await bodyTextarea.fill('{"test":"release-gate"}');

  await page.getByRole('button', { name: 'Send request' }).click();

  const statusLabel = page.getByLabel('Response status code');
  await statusLabel.waitFor({ state: 'visible', timeout: 40_000 });
  await expect(statusLabel).toContainText('200');

  assertDirectFlight(requests, 'httpbin.org');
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
  await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();

  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
  await expect(page.getByLabel('Response status code')).toContainText('200');

  assertDirectFlight(requests, 'httpbin.org');
});

// ── PATCH ─────────────────────────────────────────────────────────────────────

test('PATCH request executes and shows response', async ({ projectPage: page, user, project }) => {
  const ep = await createEndpoint(user.token, project.id, {
    name: 'PATCH httpbin',
    method: 'PATCH',
    path: `${HTTPBIN}/patch`,
  });
  await page.reload();
  await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();

  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
  await expect(page.getByLabel('Response status code')).toContainText('200');

  assertDirectFlight(requests, 'httpbin.org');
});

// ── DELETE ────────────────────────────────────────────────────────────────────

test('DELETE request executes and shows response', async ({ projectPage: page, user, project }) => {
  const ep = await createEndpoint(user.token, project.id, {
    name: 'DELETE httpbin',
    method: 'DELETE',
    path: `${HTTPBIN}/delete`,
  });
  await page.reload();
  await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
  const requests = collectRequests(page);

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();

  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
  await expect(page.getByLabel('Response status code')).toContainText('200');

  assertDirectFlight(requests, 'httpbin.org');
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
  await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });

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

// ── Zero-leak: no execution through Laravel ───────────────────────────────────

test('no execution request is routed through the Laravel backend', async ({
  endpointPage: page,
  project,
  endpoint,
}) => {
  const laravelExecutionRequests: string[] = [];

  // Capture any POST/PUT/PATCH/DELETE to localhost:8000 that happen AFTER we click Send
  // (data fetching GETs to /api/ are expected and excluded)
  page.on('request', (req) => {
    if (
      req.url().includes('localhost:8000') &&
      req.url().includes('/api/') &&
      req.method() !== 'GET'
    ) {
      laravelExecutionRequests.push(`${req.method()} ${req.url()}`);
    }
  });

  await expandProject(page, project.name);
  await openEndpoint(page, endpoint.method, endpoint.path);
  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

  expect(
    laravelExecutionRequests,
    `Execution was routed through Laravel:\n${laravelExecutionRequests.join('\n')}`,
  ).toHaveLength(0);
});
