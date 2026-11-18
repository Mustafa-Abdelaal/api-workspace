/**
 * Release-gate: Sequential request chaining — extraction rules and variable writes.
 *
 * DOD coverage:
 *   - Chaining Lifecycle Test: a login endpoint captures a token, writes it to
 *     an env variable, and a subsequent request uses it via interpolation.
 *   - Extraction to env / project / global scopes.
 *   - Invalid JSON paths handled gracefully (no error thrown, variable unset).
 */

import { test, expect } from './fixtures/test';
import { createEndpoint, createEnvironment, uniqueName } from './helpers/api-client';
import {
  expandProject,
  openEndpoint,
  openExtractionsTab,
  openVariablesPanel,
  switchVariableTab,
  expandEnvironment,
  selectProject,
  selectEnvironment,
  captureDispatchedUrls,
} from './helpers/workspace';

// ── Add extraction rule ───────────────────────────────────────────────────────

test.describe('Extraction rule management', () => {
  test('can add an extraction rule and it appears in the scripts panel', async ({
    endpointPage: page,
    project,
    endpoint,
  }) => {
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await openExtractionsTab(page);

    await page.getByRole('button', { name: 'Add extraction rule' }).click();

    // A new rule row should appear
    await expect(page.getByLabel('JSON path')).toBeVisible();
    await expect(page.getByLabel('Variable key')).toBeVisible();
    await expect(page.getByLabel('Variable scope')).toBeVisible();
  });

  test('can configure env, project, and global scope on a rule', async ({
    endpointPage: page,
    project,
    endpoint,
  }) => {
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await openExtractionsTab(page);

    for (const scope of ['Env', 'Project', 'Global'] as const) {
      await page.getByRole('button', { name: 'Add extraction rule' }).click();
      const scopeSelect = page.getByLabel('Variable scope').last();
      await scopeSelect.click();
      await page.getByRole('option', { name: scope }).click();
      await expect(scopeSelect).toContainText(scope);
    }
  });

  test('can remove an extraction rule', async ({
    endpointPage: page,
    project,
    endpoint,
  }) => {
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await openExtractionsTab(page);

    await page.getByRole('button', { name: 'Add extraction rule' }).click();
    await expect(page.getByLabel('JSON path')).toBeVisible();

    await page.getByRole('button', { name: 'Remove rule' }).click();
    await expect(page.getByLabel('JSON path')).toHaveCount(0);
  });
});

// ── Env-scope extraction after execution ─────────────────────────────────────

test.describe('Extraction after request execution', () => {
  test('extracts a value from response and writes it to an env variable', async ({
    endpointPage: page,
    user,
    project,
    endpoint,
  }) => {
    const varKey = uniqueName('extracted').toLowerCase().replace(/\s/g, '_');
    const env = await createEnvironment(user.token, project.id, 'ChainEnv');

    await selectProject(page, project.name);
    await selectEnvironment(page, env.name);
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await openExtractionsTab(page);

    await page.getByRole('button', { name: 'Add extraction rule' }).click();
    // httpbin /get returns { "url": "https://httpbin.org/get", ... }
    await page.getByLabel('JSON path').fill('url');
    await page.getByLabel('Variable key').fill(varKey);

    // Scope is already Env by default

    // Execute the request
    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

    // Check that the env variable was written
    await openVariablesPanel(page);
    await switchVariableTab(page, 'Project');

    // Expand the ChainEnv environment to see its variables
    await expandEnvironment(page, env.name);
    // Scoped to the panel: the extraction rule's own "Variable key" input holds the same value.
    await expect(
      page.getByRole('complementary', { name: 'Variables' }).locator(`input[value="${varKey}"]`),
    ).toBeVisible();
  });

  test('extracts a value and writes it to the global scope', async ({
    endpointPage: page,
    project,
    endpoint,
  }) => {
    const varKey = uniqueName('global_chain').toLowerCase().replace(/\s/g, '_');

    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await openExtractionsTab(page);

    await page.getByRole('button', { name: 'Add extraction rule' }).click();
    await page.getByLabel('JSON path').fill('url');
    await page.getByLabel('Variable key').fill(varKey);

    // Switch scope to Global
    await page.getByLabel('Variable scope').click();
    await page.getByRole('option', { name: 'Global' }).click();

    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

    // Verify global variable was written
    await openVariablesPanel(page);
    // Global tab is the default — scope to the variables panel to avoid matching the scripts panel inputs
    await expect(
      page.getByRole('complementary', { name: 'Variables' }).locator(`input[value="${varKey}"]`),
    ).toBeVisible();
  });
});

// ── Chaining lifecycle: token extraction → subsequent request ─────────────────

test.describe('Chaining lifecycle', () => {
  test('extracts token and subsequent request uses it via interpolation', async ({
    projectPage: page,
    user,
    project,
  }) => {
    // Use httpbin /post to simulate a "login" response containing a token-like field.
    // We POST a body and httpbin echoes it back under the "json" key.
    // Create both endpoints upfront so a single reload makes them both visible.
    const tokenValue = 'release-gate-token-12345';
    const varKey = 'auth_token';

    const loginEndpoint = await createEndpoint(user.token, project.id, {
      name: 'Simulated Login',
      method: 'POST',
      path: 'https://httpbin.org/post',
    });

    const chainedEndpoint = await createEndpoint(user.token, project.id, {
      name: 'Chained Request',
      method: 'GET',
      path: `https://httpbin.org/get?token={{${varKey}}}`,
    });

    // Reload once so TanStack Query fetches both endpoints before any interaction.
    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

    await expandProject(page, project.name);
    await openEndpoint(page, loginEndpoint.method, loginEndpoint.path);

    // Set the body so httpbin echoes { token: "..." } back under .json
    const { openBodyTab } = await import('./helpers/workspace');
    await openBodyTab(page);
    const bodyArea = page.getByLabel('Request body', { exact: true }).first();
    await bodyArea.fill(JSON.stringify({ token: tokenValue }));

    // Add extraction rule: json.token → auth_token (global)
    await openExtractionsTab(page);
    await page.getByRole('button', { name: 'Add extraction rule' }).click();
    await page.getByLabel('JSON path').fill('json.token');
    await page.getByLabel('Variable key').fill(varKey);
    await page.getByLabel('Variable scope').click();
    await page.getByRole('option', { name: 'Global' }).click();

    // Execute login-like request
    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

    // Verify token landed in global variables
    await openVariablesPanel(page);
    await expect(
      page.getByRole('complementary', { name: 'Variables' }).locator(`input[value="${varKey}"]`),
    ).toBeVisible();

    const capturedUrls = captureDispatchedUrls(page);

    await openEndpoint(page, chainedEndpoint.method, chainedEndpoint.path);
    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

    // The second request should contain the extracted token value in its resolved URL
    expect(
      capturedUrls.some((u) => u.includes(tokenValue)),
      `Expected dispatched URL to contain "${tokenValue}". Actual URLs: ${capturedUrls.join(', ')}`,
    ).toBeTruthy();
  });
});

// ── Invalid path — graceful degradation ───────────────────────────────────────

test.describe('Invalid extraction path', () => {
  test('invalid JSON path does not crash the app — response still shown', async ({
    endpointPage: page,
    project,
    endpoint,
  }) => {
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await openExtractionsTab(page);

    await page.getByRole('button', { name: 'Add extraction rule' }).click();
    await page.getByLabel('JSON path').fill('this.path.does.not.exist');
    await page.getByLabel('Variable key').fill('nonexistent_var');

    // Execute — must not throw an unhandled error or blank the page
    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

    // The response viewer must still be functional
    await expect(page.getByLabel('Response status code')).toBeVisible();
    // No crash dialog
    await expect(page.getByText(/unexpected error|something went wrong/i)).toHaveCount(0);
  });
});
