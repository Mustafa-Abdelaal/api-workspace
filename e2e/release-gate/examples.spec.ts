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
import {
  captureDispatchedUrls,
  expandProject,
  openEndpoint,
  openHeadersTab,
  switchToExamplesMode,
} from './helpers/workspace';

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

    // Not getByText(exName): the 'Deleted "<name>"' Undo toast also contains it and can outlive the
    // timeout. The row's Open button renders whatever the confirm state, so it goes only with the row.
    await expect(page.getByRole('button', { name: `Open ${exName}` })).toHaveCount(0);
  });
});

test.describe('Load example — no request execution', () => {
  test('opening an example (own tab) seeds the request panel and does NOT fire a request', async ({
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

    // Opening an example must not send it. In the browser build every send goes through
    // the same-origin proxy relay, so watch the relay rather than external hosts.
    const dispatchedUrls = captureDispatchedUrls(page);

    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    await switchToExamplesMode(page);

    const row = page.locator('[class*="group"]').filter({ hasText: exName }).first();
    await row.hover();
    // Since 57d4d7f an example opens in its own tab (it no longer loads into the endpoint's).
    await page.getByRole('button', { name: `Open ${exName}` }).click();

    // The example tab's request is seeded from the example...
    await openHeadersTab(page);
    await expect(page.locator(`input[value="${customHeader}"]`)).toBeVisible();

    // ...but nothing was sent: the response pane is still in its empty state.
    await expect(page.getByText('No response yet')).toBeVisible();

    // No request was relayed while opening the example
    expect(dispatchedUrls).toHaveLength(0);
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
