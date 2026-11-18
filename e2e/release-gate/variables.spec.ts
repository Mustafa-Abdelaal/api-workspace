/**
 * Release-gate: Variable system — global, project, environment scopes and interpolation.
 *
 * DOD coverage:
 *   - Hierarchical Overrides Pass (env > project > global masking)
 *   - Interpolation Reliability ({{variable}} resolved in URL before dispatch)
 *   - State Layer Sanity (global vars in Zustand, project/env vars via TanStack Query)
 *   - Persistence after refresh (project and env variables survive page reload)
 */

import { test, expect } from './fixtures/test';
import {
  createProjectVariable,
  createEnvironment,
  createEnvironmentVariable,
  uniqueName,
} from './helpers/api-client';
import {
  selectProject,
  expandProject,
  openEndpoint,
  openVariablesPanel,
  switchVariableTab,
  expandEnvironment,
  selectEnvironment,
  captureDispatchedUrls,
} from './helpers/workspace';

// ── Global variables (session-only / Zustand) ─────────────────────────────────

test.describe('Global variables', () => {
  test('can add and remove a global variable via the panel', async ({ authedPage: page }) => {
    await openVariablesPanel(page);
    // Already on Global tab by default

    await page.getByRole('button', { name: 'Add Variable' }).click();

    const nameInputs = page.getByLabel('Variable name');
    const valueInputs = page.getByLabel('Variable value');
    const lastNameInput = nameInputs.last();
    const lastValueInput = valueInputs.last();

    await lastNameInput.fill('global_key');
    await lastValueInput.fill('global_value');

    // Entry persists in the panel
    await expect(lastNameInput).toHaveValue('global_key');
    await expect(lastValueInput).toHaveValue('global_value');

    // Remove it
    await page.getByRole('button', { name: 'Remove variable' }).last().click();
    await expect(page.locator('[aria-label="Variable name"][value="global_key"]')).toHaveCount(0);
  });
});

// ── Project variables (TanStack Query / backend persisted) ────────────────────
// Since Phase 6.1 the panel's Project tab shows project variables per environment
// (the flat, environment-independent list is no longer rendered), so these seed an
// environment variable and look for it under its environment.

test.describe('Project variables', () => {
  test('environment variable seeded via API is visible in the Project tab', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const env = await createEnvironment(user.token, project.id, uniqueName('VarEnv'));
    await createEnvironmentVariable(user.token, env.id, 'project_key', 'project_value');

    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await selectProject(page, project.name);
    await openVariablesPanel(page);
    await switchVariableTab(page, 'Project');
    await expandEnvironment(page, env.name);

    // No stray blank row — every rendered name input has a real value.
    // (`.filter({ hasText: '' })` would match every <input> here regardless of its
    // value, since native inputs render their value as an attribute, not text
    // content — `[value=""]` is the correct way to find an actually-empty one.)
    await expect(page.locator('[aria-label="Variable name"][value=""]')).toHaveCount(0);
    await expect(page.locator('input[value="project_key"]')).toBeVisible();
  });

  test('environment variable persists after page refresh', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const env = await createEnvironment(user.token, project.id, uniqueName('PersistEnv'));
    await createEnvironmentVariable(user.token, env.id, 'persist_key', 'persist_value');

    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await selectProject(page, project.name);
    await openVariablesPanel(page);
    await switchVariableTab(page, 'Project');
    await expandEnvironment(page, env.name);
    await expect(page.locator('input[value="persist_key"]')).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await selectProject(page, project.name);
    await openVariablesPanel(page);
    await switchVariableTab(page, 'Project');
    await expandEnvironment(page, env.name);
    await expect(page.locator('input[value="persist_key"]')).toBeVisible();
  });
});

// ── Variable interpolation ─────────────────────────────────────────────────────

test.describe('Variable interpolation', () => {
  test('{{variable}} in URL is resolved before the request is dispatched', async ({
    endpointPage: page,
    project,
    endpoint,
  }) => {
    // Set a global variable that contains the httpbin base URL
    await openVariablesPanel(page);
    await page.getByRole('button', { name: 'Add Variable' }).click();
    await page.getByLabel('Variable name').last().fill('httpbin_base');
    await page.getByLabel('Variable value').last().fill('https://httpbin.org');

    // Capture the actual URL the dispatch relay sends to
    const externalRequests = captureDispatchedUrls(page);

    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);

    // Override the URL with a template
    const urlInput = page.getByLabel('Request URL').first();
    await urlInput.fill('{{httpbin_base}}/get');

    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

    // The dispatched URL must be the resolved URL, not the literal template string
    expect(externalRequests.some((u) => u.startsWith('https://httpbin.org/get'))).toBeTruthy();
    expect(externalRequests.some((u) => u.includes('{{httpbin_base}}'))).toBeFalsy();
  });
});

// ── Resolution order: env > project > global ──────────────────────────────────

test.describe('Resolution order', () => {
  test('environment variable shadows an identical project variable', async ({
    endpointPage: page,
    user,
    project,
    endpoint,
  }) => {
    const key = 'shadow_key';
    const projectValue = 'from_project';
    const envValue = 'from_env';

    await createProjectVariable(user.token, project.id, key, projectValue);
    const env = await createEnvironment(user.token, project.id, 'ShadowEnv');
    await createEnvironmentVariable(user.token, env.id, key, envValue);

    // Track dispatched URLs to observe which value is interpolated
    const capturedUrls = captureDispatchedUrls(page);

    await selectProject(page, project.name);
    await selectEnvironment(page, env.name);

    // Navigate to endpoint and set URL with the key
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    const urlInput = page.getByLabel('Request URL').first();
    await urlInput.fill(`https://httpbin.org/get?scope={{${key}}}`);

    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

    // The env value should win — URL should contain envValue, NOT projectValue
    expect(capturedUrls.some((u) => u.includes(envValue))).toBeTruthy();
    expect(capturedUrls.some((u) => u.includes(projectValue))).toBeFalsy();
  });
});
