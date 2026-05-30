/**
 * Release-gate: Project CRUD and persistence.
 *
 * DOD coverage:
 *   - Create project → sidebar entry
 *   - Rename project → name updates in sidebar
 *   - Delete project → removed from sidebar
 *   - Reload persistence → project survives page refresh
 */

import { test, expect } from './fixtures/test';
import { uniqueName } from './helpers/api-client';
import { selectProject, renameProject, deleteProject } from './helpers/workspace';

test.describe('Project creation', () => {
  test('creates project via sidebar inline form and shows it', async ({ authedPage: page }) => {
    const projectName = uniqueName('InlineProject');

    await page.getByRole('button', { name: 'New project' }).click();
    // Inline input appears
    const input = page.getByRole('textbox').filter({ hasText: '' }).first();
    await input.fill(projectName);
    await page.keyboard.press('Enter');

    await expect(
      page.getByRole('button', { name: `Select project ${projectName}` }),
    ).toBeVisible();
  });

  test('pressing Escape cancels inline creation without adding a project', async ({ authedPage: page }) => {
    await page.getByRole('button', { name: 'New project' }).click();
    await page.keyboard.press('Escape');
    // No empty project row should remain visible
    await expect(page.getByRole('button', { name: 'Select project' }).filter({ hasText: '' })).toHaveCount(0);
  });
});

test.describe('Project rename', () => {
  test('renames a project via the sidebar action', async ({ authedPage: page, project }) => {
    // Project was created via API — select it first so its row is visible
    await selectProject(page, project.name);

    const newName = uniqueName('RenamedProject');
    await renameProject(page, project.name, newName);

    await expect(
      page.getByRole('button', { name: `Select project ${newName}` }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: `Select project ${project.name}` }),
    ).toHaveCount(0);
  });
});

test.describe('Project deletion', () => {
  test('deletes a project and removes it from the sidebar', async ({ authedPage: page, project }) => {
    await selectProject(page, project.name);
    await deleteProject(page, project.name);

    await expect(
      page.getByRole('button', { name: `Select project ${project.name}` }),
    ).toHaveCount(0);
  });
});

test.describe('Reload persistence', () => {
  test('project created via API survives a page refresh', async ({ authedPage: page, project }) => {
    // Project is already in the backend — just reload and confirm it's there
    await page.reload();
    await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });

    await expect(
      page.getByRole('button', { name: `Select project ${project.name}` }),
    ).toBeVisible();
  });

  test('selected project is shown after selecting it and refreshing', async ({ authedPage: page, project }) => {
    await selectProject(page, project.name);
    await page.reload();
    await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });

    // The project list must still display the project
    await expect(
      page.getByRole('button', { name: `Select project ${project.name}` }),
    ).toBeVisible();
  });
});
