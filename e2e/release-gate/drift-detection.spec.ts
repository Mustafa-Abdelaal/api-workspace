/**
 * Release-gate: Schema drift detection.
 *
 * DOD coverage:
 *   - Drift Detection Accuracy: altering a response to omit a required field or
 *     return an unexpected type instantly registers a drift warning in the UI.
 *   - All four violation types: missing_required, type_mismatch, nullable_violation, enum_breach.
 *   - Valid payload shows no drift warnings.
 *
 * Strategy: set up a resource with defined fields via the API, link it to an
 * endpoint, then execute a request against httpbin.org. The response from httpbin
 * does NOT match the schema, so the drift detector fires. For the "no drift"
 * case we define a schema that matches httpbin's actual response shape.
 * httpbin's body is not wrapped in `data`, so each link sets `response_wrapped: false`
 * (since ADR 030 an endpoint expects its Resource under `data` by default).
 */

import { test, expect } from './fixtures/test';
import {
  createResource,
  createField,
  linkResourceToEndpoint,
  createEndpoint,
} from './helpers/api-client';
import { expandProject, openEndpoint } from './helpers/workspace';

// ── Missing required field ────────────────────────────────────────────────────

test('missing required field triggers a drift warning', async ({
  endpointPage: page,
  user,
  project,
  endpoint,
}) => {
  // Create a resource with a required field that httpbin /get does NOT return
  const resource = await createResource(user.token, project.id, 'MissingFieldSchema');
  await createField(user.token, resource.id, {
    name: 'absolutely_not_in_httpbin',
    type: 'string',
    required: true,
    nullable: false,
  });
  await linkResourceToEndpoint(user.token, endpoint.id, resource.id, { wrapped: false });

  await expandProject(page, project.name);
  await openEndpoint(page, endpoint.method, endpoint.path);

  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

  // The Validation tab button shows the drift count badge
  const driftBadge = page.getByLabel(/drift violations?/);
  await expect(driftBadge).toBeVisible();

  // Click Validation tab to reveal the DriftReport content
  await page.getByRole('tab', { name: /Validation/ }).click();

  // The DriftReport component shows "Missing Required" for that field.
  // Scoped to the "Drift violations" panel — ContractChecklist's "Expected
  // fields checklist" also renders the same field name alongside it.
  const driftPanel = page.getByLabel('Drift violations', { exact: true });
  await expect(driftPanel.getByText('Missing Required')).toBeVisible();
  await expect(driftPanel.getByText('absolutely_not_in_httpbin')).toBeVisible();
});

// ── Type mismatch ─────────────────────────────────────────────────────────────

test('type mismatch triggers a drift warning', async ({
  projectPage: page,
  user,
  project,
}) => {
  // httpbin /get returns { "url": "string", "origin": "string", ... }
  // Declare "url" as integer — httpbin will return a string → type_mismatch
  const ep = await createEndpoint(user.token, project.id, {
    name: 'Type Mismatch Endpoint',
    method: 'GET',
    path: 'https://httpbin.org/get',
  });
  const resource = await createResource(user.token, project.id, 'TypeMismatchSchema');
  await createField(user.token, resource.id, {
    name: 'url',
    type: 'integer', // httpbin returns a string — this will mismatch
    required: true,
    nullable: false,
  });
  await linkResourceToEndpoint(user.token, ep.id, resource.id, { wrapped: false });

  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

  await expect(page.getByLabel(/drift violations?/)).toBeVisible();
  await page.getByRole('tab', { name: /Validation/ }).click();
  // Scoped to the "Drift violations" panel — ContractChecklist's "Expected
  // fields checklist" also renders "url" alongside it.
  const driftPanel = page.getByLabel('Drift violations', { exact: true });
  await expect(driftPanel.getByText('Type Mismatch', { exact: true })).toBeVisible();
  await expect(driftPanel.getByText('url', { exact: true })).toBeVisible();
});

// ── Enum breach ───────────────────────────────────────────────────────────────

test('enum breach triggers a drift warning', async ({
  projectPage: page,
  user,
  project,
}) => {
  // httpbin /get returns { "url": "https://httpbin.org/get" }
  // Declare "url" as an enum with values that don't include the actual URL
  const ep = await createEndpoint(user.token, project.id, {
    name: 'Enum Breach Endpoint',
    method: 'GET',
    path: 'https://httpbin.org/get',
  });
  const resource = await createResource(user.token, project.id, 'EnumBreachSchema');
  await createField(user.token, resource.id, {
    name: 'url',
    type: 'enum',
    required: false,
    nullable: false,
    enumValues: ['allowed_value_1', 'allowed_value_2'],
  });
  await linkResourceToEndpoint(user.token, ep.id, resource.id, { wrapped: false });

  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

  await expect(page.getByLabel(/drift violations?/)).toBeVisible();
  await page.getByRole('tab', { name: /Validation/ }).click();
  await expect(page.getByText('Enum Breach', { exact: true })).toBeVisible();
});

// ── Nullable violation ────────────────────────────────────────────────────────
// httpbin cannot return null values for its own fields, so the nullable_violation
// path cannot be exercised against a live httpbin target in a pure E2E context.
// Coverage is carried entirely by driftValidator.test.ts (unit suite).
// Requires a controllable mock server that returns null values — covered by driftValidator.test.ts.
test.fixme('nullable violation is detected when a field expected non-null is null', async () => {});

// ── No drift for valid payload ─────────────────────────────────────────────────

test('valid payload matching schema shows no drift warnings', async ({
  projectPage: page,
  user,
  project,
}) => {
  // httpbin /get returns { "url": string, "origin": string, "args": object, "headers": object }
  // Declare exactly "url" as an optional string — the response will satisfy this schema.
  const ep = await createEndpoint(user.token, project.id, {
    name: 'No Drift Endpoint',
    method: 'GET',
    path: 'https://httpbin.org/get',
  });
  const resource = await createResource(user.token, project.id, 'ValidSchema');
  await createField(user.token, resource.id, {
    name: 'url',
    type: 'string',
    required: false, // optional — if present it must be a string (which it is)
    nullable: false,
  });
  await linkResourceToEndpoint(user.token, ep.id, resource.id, { wrapped: false });

  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);

  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

  // No drift badge or report
  await expect(page.getByLabel(/drift violations?/)).toHaveCount(0);
  await expect(page.getByLabel('Drift violations')).toHaveCount(0);
});
