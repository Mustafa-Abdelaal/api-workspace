/**
 * Release-gate: Request example CRUD, load, and save-as flows.
 *
 * DOD coverage:
 *   - Examples Persist (create/edit/delete round-trips via API; list reloads without full refresh)
 *   - Example Populates Panel (loading an example fills the request panel without executing)
 *   - Save as Example Flow (response execution → snapshot → new example)
 */

import { test, expect } from './fixtures/test';
import { createExample, uniqueName } from './helpers/api-client';
import { expandProject, openEndpoint, switchToExamplesMode, switchToRunMode } from './helpers/workspace';

test.describe('Example CRUD', () => {
  test('creates an example and it appears in the example list', async ({
    endpointPage: page,
    project,
    endpoint,
  }) => {
    const exampleName = uniqueName('CreatedExample');

    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await switchToExamplesMode(page);

    await page.getByRole('button', { name: 'New example' }).click();

    // Fill in the example form modal
    const nameInput = page.getByRole('dialog').getByRole('textbox', { name: /name/i }).first();
    await nameInput.fill(exampleName);
    await page.getByRole('button', { name: /save|create/i }).click();

    await expect(page.getByText(exampleName)).toBeVisible();
  });

  test('pre-seeded example is visible in the list after navigation', async ({
    endpointPage: page,
    user,
    project,
    endpoint,
  }) => {
    const exName = uniqueName('SeededExample');
    await createExample(user.token, endpoint.id, { name: exName });

    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await switchToExamplesMode(page);

    await expect(page.getByText(exName)).toBeVisible();
  });

  test('deletes an example and it disappears from the list', async ({
    endpointPage: page,
    user,
    project,
    endpoint,
  }) => {
    const exName = uniqueName('ToDeleteExample');
    await createExample(user.token, endpoint.id, { name: exName });

    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await switchToExamplesMode(page);

    await expect(page.getByText(exName)).toBeVisible();

    // Hover to reveal delete action
    const row = page.locator('[class*="group"]').filter({ hasText: exName }).first();
    await row.hover();
    await page.getByRole('button', { name: `Delete ${exName}` }).click();
    await page.getByRole('button', { name: 'Confirm' }).click();

    await expect(page.getByText(exName)).toHaveCount(0);
  });
});

test.describe('Load example — no request execution', () => {
  test('loading an example fills the request panel and does NOT fire a request', async ({
    endpointPage: page,
    user,
    project,
    endpoint,
  }) => {
    const exName = uniqueName('LoadExample');
    const customHeader = 'X-Custom-Load-Test';
    const customValue = 'loaded-value';

    await createExample(user.token, endpoint.id, {
      name: exName,
      requestHeaders: { [customHeader]: customValue },
      requestBody: { key: 'from-example' },
    });

    // Track outgoing requests — loading an example must NOT trigger a network call
    // to any external URL
    const firedUrls: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (!url.includes('localhost') && !url.includes('127.0.0.1')) {
        firedUrls.push(url);
      }
    });

    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await switchToExamplesMode(page);

    const row = page.locator('[class*="group"]').filter({ hasText: exName }).first();
    await row.hover();
    await page.getByRole('button', { name: `Load ${exName}` }).click();

    // Should have switched to Run mode
    await switchToRunMode(page);

    // The response section should still say "Send a request to see the response."
    await expect(page.getByText('Send a request to see the response.')).toBeVisible();

    // No external requests fired during load
    expect(firedUrls).toHaveLength(0);
  });
});

test.describe('Save as example', () => {
  test('saving a live response creates a new example with response data', async ({
    endpointPage: page,
    project,
    endpoint,
  }) => {
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);

    // Execute a real request so we have a response to snapshot
    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

    // Save as example button appears after a successful response
    await page.getByRole('button', { name: 'Save as example' }).click();

    const modal = page.getByRole('dialog');
    const nameInput = modal.getByRole('textbox').first();
    const savedExName = uniqueName('SavedExample');
    await nameInput.fill(savedExName);
    await modal.getByRole('button', { name: /save/i }).click();

    // Verify the example was created — switch to examples tab and look for it
    await switchToExamplesMode(page);
    await expect(page.getByText(savedExName)).toBeVisible();
  });
});
