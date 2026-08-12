/**
 * Release-gate: Base UI Select/Checkbox's hidden native <input> must not remain
 * script-focusable, which is what causes it to leak into a real assistive-tech
 * accessibility tree despite already being marked aria-hidden="true" (Phase 6.2
 * P1-2).
 *
 * Root cause: Base UI's Select/Checkbox render a hidden <input> for native form
 * association, already marked aria-hidden="true"/tabindex="-1" — but per the ARIA
 * spec, aria-hidden must not be relied on to hide content that remains focusable
 * (Base UI calls .focus() on this input programmatically), so real AT can still
 * encounter it. `inert` is the correct primitive here: unlike aria-hidden, it also
 * strips focusability itself, closing the gap. See CLAUDE.md §9 for the full note.
 *
 * Methodology note: `page.getByRole('textbox')` was confirmed, live, NOT to expose
 * this hidden input either before or after the fix (Chromium's real accessibility
 * tree — which is what `getByRole` queries via CDP — already excludes it based on
 * aria-hidden alone). The original audit finding reproduces via a stray, unlabeled
 * `input[aria-hidden="true"]` remaining focusable, not via a getByRole leak — so
 * this spec asserts the DOM-level guarantee `inert` provides (non-focusability)
 * directly, which is the actual, verifiable, red/green-provable mechanism.
 */

import { test, expect } from './fixtures/test';
import { openEndpoint, selectEnvironment } from './helpers/workspace';
import { createEnvironment, uniqueName } from './helpers/api-client';

async function expectHiddenInputsInert(page: import('@playwright/test').Page, minCount: number) {
  const hiddenInputs = page.locator('input[aria-hidden="true"]');
  await expect(hiddenInputs.first()).toBeAttached();
  const count = await hiddenInputs.count();
  expect(count).toBeGreaterThanOrEqual(minCount);

  const results = await hiddenInputs.evaluateAll((inputs) =>
    inputs.map((i) => ({
      inert: (i as HTMLInputElement).inert,
      focusSucceeded: (() => {
        (i as HTMLInputElement).focus();
        return document.activeElement === i;
      })(),
    })),
  );
  for (const result of results) {
    expect(result.inert).toBe(true);
    expect(result.focusSucceeded).toBe(false);
  }
}

test.describe('Select/Checkbox hidden-input accessibility', () => {
  test('environment picker\'s hidden input is inert and unfocusable', async ({
    projectPage: page,
    user,
    project,
  }) => {
    const envName = uniqueName('A11yEnv');
    await createEnvironment(user.token, project.id, envName);
    await selectEnvironment(page, envName);

    await expect(page.getByRole('combobox', { name: 'Active environment' })).toBeVisible();
    await expectHiddenInputsInert(page, 1);
  });

  test('HTTP method picker\'s hidden input is inert and unfocusable', async ({
    endpointPage: page,
    endpoint,
  }) => {
    await openEndpoint(page, endpoint.method, endpoint.path);

    await expect(page.getByRole('combobox', { name: 'HTTP method' })).toBeVisible();
    await expectHiddenInputsInert(page, 1);
  });
});
