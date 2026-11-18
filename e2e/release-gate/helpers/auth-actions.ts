/**
 * UI-level auth interactions.
 * Used for tests that explicitly verify the login/register/logout flows.
 * For non-auth tests that just need an authenticated session, use injectAuth
 * from the fixtures instead (faster — skips the UI entirely).
 */

import type { Page } from '@playwright/test';

const DEFAULT_PASSWORD = 'Password123!';

export async function registerViaUI(
  page: Page,
  name: string,
  email: string,
  password = DEFAULT_PASSWORD,
): Promise<void> {
  await page.goto('/register');
  await page.locator('#name').fill(name);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('#password_confirmation').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('**/workspace');
}

export async function loginViaUI(
  page: Page,
  email: string,
  password = DEFAULT_PASSWORD,
): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/workspace');
}

export async function logoutViaUI(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await page.waitForURL('**/login');
}
