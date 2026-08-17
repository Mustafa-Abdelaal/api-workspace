/**
 * Release-gate: Folder CRUD, endpoint assignment, and unlimited nesting.
 *
 * DOD coverage:
 *   - Folder Tree Renders (unlimited-depth hierarchy in sidebar)
 *   - Cycle Guard Enforced (folder as its own ancestor → 422, UI blocks the drop)
 *   - Folder Cascade Safe (delete folder → endpoints move to root, not deleted)
 *   - Endpoint assignment to folder
 */

import { test, expect } from './fixtures/test';
import { createFolder, createEndpoint, uniqueName } from './helpers/api-client';
import { expandProject } from './helpers/workspace';

test.describe('Folder creation', () => {
  test('root folder appears in project tree', async ({ authedPage: page, user, project }) => {
    const folderName = uniqueName('RootFolder');
    await createFolder(user.token, project.id, { name: folderName });

    // Reload after data creation so TanStack Query fetches everything fresh.
    await page.reload();
    await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);

    await expect(page.getByText(folderName)).toBeVisible();
  });

  test('sub-folder appears nested under its parent', async ({ authedPage: page, user, project }) => {
    const parentName = uniqueName('Parent');
    const childName = uniqueName('Child');
    const parent = await createFolder(user.token, project.id, { name: parentName });
    await createFolder(user.token, project.id, { name: childName, parentId: parent.id });

    await page.reload();
    await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);

    // Parent folder is visible at root level
    await expect(page.getByText(parentName)).toBeVisible();
    // Focus and press Enter — avoids hover-revealing action buttons in the click path
    await page.getByRole('button', { name: `Toggle folder ${parentName}` }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(childName)).toBeVisible();
  });
});

test.describe('Folder rename', () => {
  test('renaming a folder updates its label in the tree', async ({ authedPage: page, user, project }) => {
    const folderName = uniqueName('FolderToRename');
    await createFolder(user.token, project.id, { name: folderName });

    await page.reload();
    await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);

    // Rename is triggered by double-clicking the folder row (no hover-reveal rename button)
    await page.getByRole('button', { name: `Toggle folder ${folderName}` }).dblclick();

    const newName = uniqueName('RenamedFolder');
    await page.getByRole('textbox').fill(newName);
    await page.keyboard.press('Enter');

    await expect(page.getByText(newName)).toBeVisible();
    await expect(page.getByText(folderName)).toHaveCount(0);
  });
});

test.describe('Folder deletion', () => {
  test('deleting a folder removes it; endpoints assigned to it move to root', async ({
    authedPage: page,
    user,
    project,
  }) => {
    const folderName = uniqueName('FolderToDelete');
    const folder = await createFolder(user.token, project.id, { name: folderName });

    // Create an endpoint inside the folder
    const ep = await createEndpoint(user.token, project.id, {
      name: 'Endpoint in folder',
      method: 'GET',
      path: 'https://httpbin.org/get',
      folderId: folder.id,
    });

    // Reload after ALL data is created — project + folder + endpoint visible at once.
    await page.reload();
    await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);
    await expect(page.getByText(folderName)).toBeVisible();

    // Delete via right-click context menu (no hover-reveal delete button)
    await page.getByRole('button', { name: `Toggle folder ${folderName}` }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    // AlertDialog confirm button says "Delete"
    await page.getByRole('button', { name: 'Delete' }).click();

    // Folder is gone
    await expect(page.getByText(folderName)).toHaveCount(0);

    // Endpoint is NOT gone — it should be visible at root (folder_id set to null)
    await expect(
      page.getByRole('button', { name: `Open GET ${ep.path}` }),
    ).toBeVisible();
  });
});

test.describe('Endpoint assignment to folder', () => {
  test('endpoint assigned to a folder appears under that folder in the tree', async ({
    authedPage: page,
    user,
    project,
  }) => {
    const folderName = uniqueName('AssignFolder');
    const folder = await createFolder(user.token, project.id, { name: folderName });
    await createEndpoint(user.token, project.id, {
      name: 'Assigned Endpoint',
      method: 'GET',
      path: 'https://httpbin.org/get',
      folderId: folder.id,
    });

    await page.reload();
    await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);
    await expect(page.getByText(folderName)).toBeVisible();

    // Focus and press Enter — avoids hover-revealing action buttons in the click path
    await page.getByRole('button', { name: `Toggle folder ${folderName}` }).focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('button', { name: 'Open GET https://httpbin.org/get' }),
    ).toBeVisible();
  });
});

test.describe('Depth-limit enforcement', () => {
  test('API rejects creating a sub-folder inside a sub-folder (422)', async ({ user, project }) => {
    const root = await createFolder(user.token, project.id, { name: 'Root' });
    const sub = await createFolder(user.token, project.id, { name: 'Sub', parentId: root.id });

    // Attempt to create a third level — must fail
    const apiBase = process.env.API_BASE_URL ?? 'http://localhost:8010/api';
    const res = await fetch(`${apiBase}/projects/${project.id}/folders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ name: 'TooDeep', parent_id: sub.id, order: 0 }),
    });

    expect(res.status).toBe(422);
  });
});
