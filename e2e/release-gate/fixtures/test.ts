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

async function waitForWorkspace(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });
}

// ── Fixture interface ─────────────────────────────────────────────────────────

interface ReleaseGateFixtures {
  /** A freshly registered user with a valid Sanctum token. */
  user: TestUser;

  /**
   * A page navigated to /workspace with the fixture user pre-authenticated.
   * Use this for any test that needs a logged-in workspace without caring about
   * the auth flow itself (and does NOT need pre-seeded project/endpoint data).
   */
  authedPage: Page;

  /** A project owned by the fixture user. */
  project: TestProject;

  /**
   * A page at /workspace with auth injected AND the `project` fixture already
   * created in the DB. The page is reloaded after project creation so TanStack
   * Query picks up the new project on its initial fetch.
   *
   * Use instead of `authedPage` when the test also uses the `project` fixture.
   */
  projectPage: Page;

  /**
   * An endpoint in the fixture project pointing to httpbin.org/get (GET).
   * Safe to execute in execution/chaining tests without hitting internal infra.
   */
  endpoint: TestEndpoint;

  /** A POST endpoint in the fixture project for body-required tests. */
  postEndpoint: TestEndpoint;

  /**
   * A page at /workspace with auth injected AND both `project` + `endpoint`
   * already created in the DB. The page is reloaded after all data is created.
   *
   * Use instead of `authedPage` when the test also uses the `endpoint` fixture.
   */
  endpointPage: Page;

  /**
   * Same as endpointPage but waits for `postEndpoint` to be created.
   * Use when the test needs the POST httpbin fixture endpoint visible.
   */
  postEndpointPage: Page;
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
    await waitForWorkspace(page);
    await use(page);
  },

  project: async ({ user }, use) => {
    const p = await createProject(user.token);
    await use(p);
    // Cleanup is best-effort — tests that delete the project will fail here, which is fine.
  },

  projectPage: async ({ authedPage, project }, use) => {
    // authedPage navigated to /workspace before `project` was created.
    // Reload so TanStack Query fetches the now-existing project.
    await authedPage.reload();
    await waitForWorkspace(authedPage);
    // Wait for the project list API call to complete and the project to appear.
    // (staleTime:5min means the auth bar appears before the projects query resolves.)
    await authedPage
      .getByRole('button', { name: `Select project ${project.name}` })
      .waitFor({ state: 'visible', timeout: 10_000 });
    await use(authedPage);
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

  endpointPage: async ({ authedPage, endpoint: _endpoint, project }, use) => {
    // authedPage navigated before project/endpoint were created.
    // Reload and wait for the project to appear before handing off.
    await authedPage.reload();
    await waitForWorkspace(authedPage);
    await authedPage
      .getByRole('button', { name: `Select project ${project.name}` })
      .waitFor({ state: 'visible', timeout: 10_000 });
    await use(authedPage);
  },

  postEndpointPage: async ({ authedPage, postEndpoint: _postEndpoint, project }, use) => {
    // Mirrors endpointPage but waits for postEndpoint instead of endpoint.
    await authedPage.reload();
    await waitForWorkspace(authedPage);
    await authedPage
      .getByRole('button', { name: `Select project ${project.name}` })
      .waitFor({ state: 'visible', timeout: 10_000 });
    await use(authedPage);
  },
});

export { expect };
