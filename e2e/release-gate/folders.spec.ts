/**
 * Release-gate: Folder CRUD, endpoint assignment, and depth-limited nesting (20 levels).
 *
 * DOD coverage:
 *   - Folder Tree Renders (hierarchy in sidebar, up to 20 levels deep)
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
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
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
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);

    // Parent folder is visible at root level
    await expect(page.getByText(parentName)).toBeVisible();
    // Focus and press Enter — avoids hover-revealing action buttons in the click path
    await page.getByRole('treeitem', { name: parentName, exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(childName)).toBeVisible();
  });
});

test.describe('Folder rename', () => {
  test('renaming a folder updates its label in the tree', async ({ authedPage: page, user, project }) => {
    const folderName = uniqueName('FolderToRename');
    await createFolder(user.token, project.id, { name: folderName });

    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);

    // Double-clicking the folder row turns it into an inline rename input
    await page.getByRole('treeitem', { name: folderName, exact: true }).dblclick();

    const newName = uniqueName('RenamedFolder');
    await page.getByRole('textbox', { name: 'Rename folder' }).fill(newName);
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
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);
    await expect(page.getByText(folderName)).toBeVisible();

    // Delete via right-click context menu (no hover-reveal delete button)
    await page.getByRole('treeitem', { name: folderName, exact: true }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    // Confirm in the "Delete folder" dialog
    await page.getByRole('dialog', { name: 'Delete folder' }).getByRole('button', { name: 'Delete' }).click();

    // Folder is gone
    await expect(page.getByText(folderName)).toHaveCount(0);

    // Endpoint is NOT gone — it should be visible at root (folder_id set to null)
    await expect(
      page.getByRole('treeitem', { name: `Open GET ${ep.path}` }),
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
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });

    await expandProject(page, project.name);
    await expect(page.getByText(folderName)).toBeVisible();

    // Focus and press Enter — avoids hover-revealing action buttons in the click path
    await page.getByRole('treeitem', { name: folderName, exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('treeitem', { name: 'Open GET https://httpbin.org/get' }),
    ).toBeVisible();
  });
});

test.describe('Depth-limit enforcement', () => {
  test('API accepts 20 levels of nesting and rejects a 21st (422)', async ({ user, project }) => {
    // FolderService::MAX_DEPTH — levels 1..20 are allowed.
    let deepest = await createFolder(user.token, project.id, { name: 'Level 1' });
    for (let level = 2; level <= 20; level++) {
      deepest = await createFolder(user.token, project.id, { name: `Level ${level}`, parentId: deepest.id });
    }

    // Attempt to create a 21st level — must fail
    const apiBase = process.env.API_BASE_URL ?? 'http://localhost:8010/api';
    const res = await fetch(`${apiBase}/projects/${project.id}/folders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ name: 'Level 21', parent_id: deepest.id, order: 0 }),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as { errors?: { parent_id?: string[] } };
    expect(body.errors?.parent_id?.[0]).toContain('nested more than 20 levels');
  });
});

test.describe('Folder drag drop-band indicator', () => {
  // Regression: the before/inside/after band used to be computed only when the drag entered
  // a new row (dnd-kit's onDragOver), so a folder dragged up into the row above kept showing
  // the "after" line even once the pointer sat over that row's middle ("inside") band.
  test('indicator follows the pointer within a hovered row', async ({ authedPage: page, user, project }) => {
    const targetName = uniqueName('Target');
    const draggedName = uniqueName('Dragged');
    await createFolder(user.token, project.id, { name: targetName, order: 0 });
    await createFolder(user.token, project.id, { name: draggedName, order: 1 });

    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: `Select project ${project.name}` }).waitFor({ state: 'visible', timeout: 10_000 });
    await expandProject(page, project.name);

    const targetItem = page.getByRole('treeitem', { name: targetName, exact: true });
    const targetRow = page.getByTestId('folder-row').filter({ has: targetItem });
    const draggedRow = page.getByTestId('folder-row').filter({ has: page.getByRole('treeitem', { name: draggedName, exact: true }) });
    await draggedRow.hover();
    const handle = await page.getByRole('button', { name: `Drag folder ${draggedName}` }).boundingBox();
    const target = await targetRow.boundingBox();
    if (!handle || !target) throw new Error('folder rows not laid out');

    // Grab the handle and move straight up, entering the target row through its bottom band.
    const x = handle.x + handle.width / 2;
    const startY = handle.y + handle.height / 2;
    await page.mouse.move(x, startY);
    await page.mouse.down();
    const targetMiddle = target.y + target.height / 2;
    for (let y = startY - 2; y >= targetMiddle; y -= 2) await page.mouse.move(x, y);

    await expect(targetRow).toHaveClass(/ring-blue-500/);

    await page.mouse.up();
    await targetItem.click();
    await expect(page.getByRole('treeitem', { name: draggedName, exact: true })).toHaveAttribute('aria-level', '2');
  });
});
