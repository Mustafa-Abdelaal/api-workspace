/**
 * Extended Playwright test with release-gate fixtures.
 *
 * Every fixture creates fresh, isolated data via the API so tests never share
 * state and can run in any order. Import `test` and `expect` from this file
 * instead of '@playwright/test' in all release-gate specs.
 */

import { test as base, expect, type Page } from '@playwright/test';
import {
  registerUser,
  createProject,
  createEndpoint,
  type TestUser,
  type TestProject,
  type TestEndpoint,
} from '../helpers/api-client';

// Zustand persist key — must match AUTH_STORAGE_KEY in src/lib/authStore.ts
const AUTH_STORAGE_KEY = 'auth-storage';

/**
 * Inject a Sanctum token into localStorage before the first page script runs.
 * The Zustand persist middleware reads this key on init, giving the app a fully
 * authenticated session without touching the login page.
 */
export async function injectAuth(
  page: Page,
  token: string,
  user: Pick<TestUser, 'id' | 'name' | 'email'>,
): Promise<void> {
  await page.addInitScript(
    ([key, data]: [string, unknown]) => localStorage.setItem(key as string, JSON.stringify(data)),
    [AUTH_STORAGE_KEY, { state: { token, user: { id: user.id, name: user.name, email: user.email } }, version: 0 }] as [string, unknown],
  );
}

// ── Fixture interface ─────────────────────────────────────────────────────────

interface ReleaseGateFixtures {
  /** A freshly registered user with a valid Sanctum token. */
  user: TestUser;

  /**
   * A page navigated to /workspace with the fixture user pre-authenticated.
   * Use this for any test that needs a logged-in workspace without caring about
   * the auth flow itself.
   */
  authedPage: Page;

  /** A project owned by the fixture user. */
  project: TestProject;

  /**
   * An endpoint in the fixture project pointing to httpbin.org/get (GET).
   * Safe to execute in execution/chaining tests without hitting internal infra.
   */
  endpoint: TestEndpoint;

  /** A POST endpoint in the fixture project for body-required tests. */
  postEndpoint: TestEndpoint;
}

// ── Extended test ─────────────────────────────────────────────────────────────

export const test = base.extend<ReleaseGateFixtures>({
  user: async ({}, use) => {
    const u = await registerUser();
    await use(u);
  },

  authedPage: async ({ page, user }, use) => {
    await injectAuth(page, user.token, user);
    await page.goto('/workspace');
    // Wait for the authenticated topbar element before handing off
    await page.getByRole('button', { name: 'Log out' }).waitFor({ state: 'visible' });
    await use(page);
  },

  project: async ({ user }, use) => {
    const p = await createProject(user.token);
    await use(p);
    // Cleanup is best-effort — tests that delete the project will fail here, which is fine.
  },

  endpoint: async ({ user, project }, use) => {
    const ep = await createEndpoint(user.token, project.id, {
      name: 'GET httpbin',
      method: 'GET',
      path: 'https://httpbin.org/get',
    });
    await use(ep);
  },

  postEndpoint: async ({ user, project }, use) => {
    const ep = await createEndpoint(user.token, project.id, {
      name: 'POST httpbin',
      method: 'POST',
      path: 'https://httpbin.org/post',
    });
    await use(ep);
  },
});

export { expect };
