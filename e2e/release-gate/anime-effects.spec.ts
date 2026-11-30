/**
 * Release-gate: the anime effects level survives a reload, and a Send at Bold draws on the
 * canvas without ever catching a click (docs/plans/SAKUGA-FX-2.md slice 2).
 *
 * jsdom has no 2D canvas, so the unit tests cannot prove the canvas element exists and is
 * transparent to the pointer; this is the one place that does.
 */

import { test, expect } from './fixtures/test';
import { expandProject, openEndpoint } from './helpers/workspace';

test('the picked anime effects level is kept after a reload, and a Send at Bold draws a click-through canvas', async ({
  endpointPage: page,
  project,
  endpoint,
}) => {
  // Menu items and buttons only: Playwright clicks on the Base UI Select are flaky.
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitemradio', { name: 'Bold' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('animeEffects'))).toBe('bold');

  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Bold' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');

  await expandProject(page, project.name);
  await openEndpoint(page, endpoint.method, endpoint.path);
  await page.getByRole('button', { name: 'Send request' }).click();

  const canvas = page.locator('canvas[aria-hidden="true"]');
  await expect(canvas).toBeAttached({ timeout: 40_000 });
  await expect(canvas).toHaveCSS('pointer-events', 'none');
});
