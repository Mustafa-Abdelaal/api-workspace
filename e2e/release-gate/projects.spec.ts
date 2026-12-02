/**
 * Release-gate: Project CRUD and persistence.
 *
 * DOD coverage:
 *   - Create project → sidebar shows it
 *   - Rename project → name updates in sidebar
 *   - Delete project → removed from sidebar
 *   - Reload persistence → project survives page refresh
 *
 * The sidebar shows one project at a time: its header is a switcher listing every project.
 */

import { test, expect } from './fixtures/test';
import { uniqueName } from './helpers/api-client';
import { selectProject, renameProject, deleteProject, currentProject, projectSwitcher, startNewProject } from './helpers/workspace';

test.describe('Project creation', () => {
  test('creates project via sidebar inline form and shows it', async ({ authedPage: page }) => {
    const projectName = uniqueName('InlineProject');

    await startNewProject(page);
    await page.getByRole('textbox', { name: 'New project name' }).fill(projectName);
    await page.keyboard.press('Enter');

    await expect(currentProject(page, projectName)).toBeVisible();
  });

  test('pressing Escape cancels inline creation without adding a project', async ({ authedPage: page }) => {
    await startNewProject(page);
    const input = page.getByRole('textbox', { name: 'New project name' });
    await expect(input).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(input).toHaveCount(0);
  });
});

test.describe('Project rename', () => {
  test('renames a project via the sidebar action', async ({ projectPage: page, project }) => {
    const newName = uniqueName('RenamedProject');
    await renameProject(page, project.name, newName);

    await expect(currentProject(page, newName)).toBeVisible();
    await expect(currentProject(page, project.name)).toHaveCount(0);
  });
});

test.describe('Project deletion', () => {
  test('deletes a project and removes it from the sidebar', async ({ projectPage: page, project }) => {
    await deleteProject(page, project.name);

    await expect(currentProject(page, project.name)).toHaveCount(0);
    await projectSwitcher(page).click();
    await expect(page.getByRole('menuitem', { name: project.name })).toHaveCount(0);
  });
});

test.describe('Reload persistence', () => {
  test('project created via API survives a page refresh', async ({ projectPage: page, project }) => {
    // projectPage already reloaded after project creation and put the sidebar on it
    await expect(currentProject(page, project.name)).toBeVisible();
  });

  test('selected project is shown after selecting it and refreshing', async ({ projectPage: page, project }) => {
    await selectProject(page, project.name);
    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

    await expect(currentProject(page, project.name)).toBeVisible();
  });
});
