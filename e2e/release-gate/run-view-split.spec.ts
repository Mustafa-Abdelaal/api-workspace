/**
 * Release-gate: the Run view gives the editor the room before the first Send and splits 50/50 after it
 * (UX-run-view-editor-space).
 *
 * DOD coverage, at 1440, 1100 and 800px wide:
 *   - Before the first Send the response is only a thin header row ("nothing sent yet") and the request
 *     editors get room for at least five field rows under the section tabs.
 *   - After a Send the response takes about half of the Run view.
 *   - A dragged divider survives a reload; a double-click on it goes back to the default layout.
 *
 * jsdom has no layout, so these sizes can only be proven in a real browser.
 */

import { test, expect } from './fixtures/test';
import { expandProject, openEndpoint } from './helpers/workspace';

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1100, height: 900 },
  { width: 800, height: 900 },
];

// A field row is h-7 (28px) in the key-value editors.
const FIVE_ROWS = 5 * 28;

async function paneHeights(page: import('@playwright/test').Page) {
  return page.getByTitle('Drag to resize · Double-click to reset', { exact: true }).evaluate((divider) => {
    const container = divider.parentElement!.getBoundingClientRect();
    const handle = divider.getBoundingClientRect();
    const tabs = document.querySelector('[role="tablist"][aria-label="Request sections"]')!.getBoundingClientRect();
    return {
      request: handle.top - container.top,
      response: container.bottom - handle.bottom,
      editorRoom: handle.top - tabs.bottom,
    };
  });
}

test.describe('Run view request/response split', () => {
  for (const viewport of VIEWPORTS) {
    test(`editor first, then half and half at ${viewport.width}px`, async ({ endpointPage: page, project, endpoint }) => {
      await page.setViewportSize(viewport);
      await expandProject(page, project.name);
      await openEndpoint(page, endpoint.method, endpoint.path);

      await expect(page.getByText('Response · nothing sent yet')).toBeVisible();
      const before = await paneHeights(page);
      expect(before.response, 'the response is a thin header row before the first Send').toBeLessThan(100);
      expect(before.editorRoom, 'room for five field rows under the section tabs').toBeGreaterThanOrEqual(FIVE_ROWS);

      await page.getByRole('button', { name: 'Send request' }).click();
      await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });

      const after = await paneHeights(page);
      const share = after.response / (after.request + after.response);
      expect(share, 'the response takes about half of the Run view after a Send').toBeGreaterThan(0.4);
      expect(share).toBeLessThan(0.6);
    });
  }

  test('a dragged divider survives a reload and a double-click resets it', async ({ endpointPage: page, project, endpoint }) => {
    await page.setViewportSize(VIEWPORTS[0]);
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);

    const divider = page.getByTitle('Drag to resize · Double-click to reset', { exact: true });
    const box = (await divider.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 60, { steps: 8 });
    await page.mouse.up();
    const dragged = await paneHeights(page);

    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);
    const reloaded = await paneHeights(page);
    expect(Math.abs(reloaded.request - dragged.request)).toBeLessThan(4);

    await page.getByTitle('Drag to resize · Double-click to reset', { exact: true }).dblclick();
    await expect(page.getByText('Response · nothing sent yet')).toBeVisible();
    const reset = await paneHeights(page);
    expect(reset.response).toBeLessThan(100);
  });
});
