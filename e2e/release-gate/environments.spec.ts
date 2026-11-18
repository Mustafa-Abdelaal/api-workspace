/**
 * Release-gate: Environment lifecycle and active-environment persistence.
 *
 * DOD coverage:
 *   - Create / rename / delete environments
 *   - Activate environment → shown in topbar selector
 *   - Active environment ID restored after page reload (localStorage persistence)
 *   - Active environment + {{base_url}} chip resolution survive /profile navigation (Phase 5.7 §1d)
 */

import { test, expect } from './fixtures/test';
import {
  createEnvironment,
  createEnvironmentVariable,
  createEndpoint,
  uniqueName,
} from './helpers/api-client';
import {
  selectProject,
  expandProject,
  openEndpoint,
  openVariablesPanel,
  switchVariableTab,
  selectEnvironment,
} from './helpers/workspace';

test.describe('Environment creation', () => {
  test('creates an environment and it appears in the panel list', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const envName = uniqueName('NewEnv');
    await createEnvironment(user.token, project.id, envName);

    await selectProject(page, project.name);
    await openVariablesPanel(page);
    await switchVariableTab(page, 'Project');

    await expect(page.getByRole('button', { name: `Activate ${envName}` })).toBeVisible();
  });

  test('creates an environment via the panel + Add Environment button', async ({
    projectPage: page,
    project,
  }) => {
    await selectProject(page, project.name);
    await openVariablesPanel(page);
    await switchVariableTab(page, 'Project');

    await page.getByRole('button', { name: 'Add Environment' }).click();

    // A new environment row should appear with a default name
    const rows = page.getByRole('button', { name: /^Activate / });
    await expect(rows.first()).toBeVisible();
  });
});

test.describe('Environment rename', () => {
  test('renames an environment by editing its name input', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const originalName = uniqueName('OriginalEnv');
    await createEnvironment(user.token, project.id, originalName);

    await selectProject(page, project.name);
    await openVariablesPanel(page);
    await switchVariableTab(page, 'Project');

    // The name is plain text until a double-click opens the name field; the row's Activate toggle
    // is labelled with the saved name, so it only changes once the rename has persisted.
    const row = page.getByRole('button', { name: `Activate ${originalName}` }).locator('..');
    await row.getByText(originalName, { exact: true }).dblclick();
    const nameInput = row.getByLabel('Environment name');
    const newName = uniqueName('RenamedEnv');
    await nameInput.fill(newName);
    await nameInput.press('Enter');

    await expect(page.getByRole('button', { name: `Activate ${newName}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Activate ${originalName}` })).toHaveCount(0);
  });
});

test.describe('Activate environment', () => {
  test('activating an environment shows it in the topbar selector', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const envName = uniqueName('ActiveEnv');
    await createEnvironment(user.token, project.id, envName);

    await selectProject(page, project.name);
    await selectEnvironment(page, envName);

    // TopBar selector should show the active environment name
    const trigger = page.getByLabel('Active environment');
    await expect(trigger).toContainText(envName);
  });

  test('switching environments updates the topbar', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const env1 = uniqueName('Env1');
    const env2 = uniqueName('Env2');
    await createEnvironment(user.token, project.id, env1);
    await createEnvironment(user.token, project.id, env2);

    await selectProject(page, project.name);

    await selectEnvironment(page, env1);
    await expect(page.getByLabel('Active environment')).toContainText(env1);

    await selectEnvironment(page, env2);
    await expect(page.getByLabel('Active environment')).toContainText(env2);
  });
});

test.describe('Active environment restoration', () => {
  test('active environment ID is restored from localStorage after page reload', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const envName = uniqueName('PersistEnv');
    await createEnvironment(user.token, project.id, envName);

    await selectProject(page, project.name);
    await selectEnvironment(page, envName);
    await expect(page.getByLabel('Active environment')).toContainText(envName);

    // Reload the page
    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    // selectedProjectId is not persisted — re-select the project so the env context loads
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });
    await selectProject(page, project.name);

    // The env selector should still show the previously selected environment
    // (localStorage activeEnvironmentId is read on boot)
    await expect(page.getByLabel('Active environment')).toContainText(envName);
  });

  test('a reload that aborts the in-flight activate request keeps the selection', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const envName = uniqueName('AbortedActivateEnv');
    await createEnvironment(user.token, project.id, envName);

    // Hold the server-side activate call open so the reload aborts it — the same race the
    // previous test lost under full-suite load, made deterministic.
    await page.route('**/api/environments/*/activate', () => new Promise<void>(() => {}));

    await selectProject(page, project.name);
    await selectEnvironment(page, envName);
    await expect(page.getByLabel('Active environment')).toContainText(envName);

    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });
    await selectProject(page, project.name);

    await expect(page.getByLabel('Active environment')).toContainText(envName);
  });
});

test.describe('Environment deletion', () => {
  test('deleting an environment removes it from the panel', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const envName = uniqueName('ToDeleteEnv');
    await createEnvironment(user.token, project.id, envName);

    await selectProject(page, project.name);
    await openVariablesPanel(page);
    await switchVariableTab(page, 'Project');

    await page.getByRole('button', { name: `Actions for ${envName}` }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('dialog', { name: 'Delete environment' }).getByRole('button', { name: 'Delete' }).click();

    await expect(page.getByRole('button', { name: `Activate ${envName}` })).toHaveCount(0);
  });
});

test.describe('Environment persistence across navigation', () => {
  /**
   * Phase 5.7 §1d regression test.
   *
   * Bug: selecting an environment then navigating to /profile and back reset
   * activeEnvironmentId to null despite localStorage persistence being declared.
   * Fix: activeEnvironmentId is now read from localStorage synchronously before
   * first render (same pattern as theme and sidebarWidth).
   */
  test('active environment and {{base_url}} chip survive /profile navigation', async ({
    projectPage: page,
    user,
    project,
  }) => {
    // Seed: environment with a base_url variable + endpoint whose URL uses it
    const env = await createEnvironment(user.token, project.id, uniqueName('NavEnv'));
    await createEnvironmentVariable(user.token, env.id, 'base_url', 'https://httpbin.org');
    const ep = await createEndpoint(user.token, project.id, {
      name: uniqueName('NavEp'),
      method: 'GET',
      path: '{{base_url}}/get',
    });

    // Select project, activate the environment, open the endpoint
    await selectProject(page, project.name);
    await selectEnvironment(page, env.name);
    await expandProject(page, project.name);
    await openEndpoint(page, ep.method, ep.path);

    // Pre-navigation: chip must be green (base_url is defined in the active env)
    const chipBefore = page.locator('span').filter({ hasText: /^\{\{base_url}}$/ }).first();
    await expect(chipBefore).toHaveClass(/bg-emerald-500/);

    // Navigate to /profile then back — this is the regression path
    await page.goto('/profile');
    await page.getByRole('link', { name: 'Back to workspace' }).waitFor({ state: 'visible' });

    await page.goto('/workspace');
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await page
      .getByRole('button', { name: `Select project ${project.name}` })
      .waitFor({ state: 'visible', timeout: 10_000 });

    // Re-select the project so the environment list loads (selectedProjectId is session-only).
    // Once the project is selected, activeEnvironmentId from localStorage should auto-restore.
    await selectProject(page, project.name);

    // Assert 1: environment selector now shows the previously active environment
    await expect(page.getByLabel('Active environment')).toContainText(env.name);

    // Assert 2: re-open the endpoint; chip must remain green (env still active)
    await openEndpoint(page, ep.method, ep.path);

    const chipAfter = page.locator('span').filter({ hasText: /^\{\{base_url}}$/ }).first();
    await expect(chipAfter).toHaveClass(/bg-emerald-500/);
  });
});
