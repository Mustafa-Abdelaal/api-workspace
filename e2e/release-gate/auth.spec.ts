/**
 * Release-gate: Authentication flows.
 *
 * DOD coverage:
 *   - Register → workspace redirect
 *   - Login → workspace redirect
 *   - Logout → login redirect
 *   - Invalid credentials → error shown (no redirect)
 *   - Protected route blocks unauthenticated access
 */

import { test, expect } from './fixtures/test';
import { registerUser, uniqueEmail, uniqueName } from './helpers/api-client';
import { registerViaUI, loginViaUI, logoutViaUI } from './helpers/auth-actions';

const PASSWORD = 'Password123!';

test.describe('Registration', () => {
  test('successful registration redirects to workspace', async ({ page }) => {
    const name = uniqueName('RegUser');
    const email = uniqueEmail('reg');
    await registerViaUI(page, name, email, PASSWORD);
    await expect(page).toHaveURL(/\/workspace/);
    // User email should appear in the topbar
    await expect(page.getByText(email)).toBeVisible();
  });

  test('duplicate email shows validation error', async ({ page }) => {
    const existing = await registerUser();
    await page.goto('/register');
    await page.locator('#name').fill('Duplicate User');
    await page.locator('#email').fill(existing.email);
    await page.locator('#password').fill(PASSWORD);
    await page.locator('#password_confirmation').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    // Should stay on register page with an error
    await expect(page).toHaveURL(/\/register/);
    await expect(page.locator('[role="alert"], [class*="destructive"], [class*="error"]').filter({ hasText: /already|taken/i }).first()).toBeVisible();
  });

  test('mismatched passwords shows validation error', async ({ page }) => {
    await page.goto('/register');
    await page.locator('#name').fill('Someone');
    await page.locator('#email').fill(uniqueEmail('mismatch'));
    await page.locator('#password').fill(PASSWORD);
    await page.locator('#password_confirmation').fill('wrong-confirm');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/register/);
  });
});

test.describe('Login', () => {
  test('valid credentials redirect to workspace', async ({ page }) => {
    const user = await registerUser();
    await loginViaUI(page, user.email, PASSWORD);
    await expect(page).toHaveURL(/\/workspace/);
    await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
  });

  test('wrong password shows error, stays on login', async ({ page }) => {
    const user = await registerUser();
    await page.goto('/login');
    await page.locator('#email').fill(user.email);
    await page.locator('#password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login/);
    // Non-422 errors appear in the global error banner (not a field error)
    await expect(page.locator('[class*="destructive"]').first()).toBeVisible();
  });

  test('unknown email shows error, stays on login', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#email').fill('nobody@test.local');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('[class*="destructive"]').first()).toBeVisible();
  });

  test('already authenticated user is redirected away from login', async ({ page, user }) => {
    // Inject auth then navigate to /login — GuestGuard should redirect to workspace
    const { injectAuth } = await import('./fixtures/test');
    await injectAuth(page, user.token, user);
    await page.goto('/login');
    await expect(page).toHaveURL(/\/workspace/);
  });
});

test.describe('Logout', () => {
  // Logs in through the UI, not `authedPage`: that fixture's addInitScript re-seeds the
  // token on every navigation, so the goto below would be authenticated again.
  test('clicking Log out clears session and redirects to login', async ({ page }) => {
    const user = await registerUser();
    await loginViaUI(page, user.email, PASSWORD);
    await logoutViaUI(page);
    await expect(page).toHaveURL(/\/login/);
    // Navigating to workspace after logout should redirect back to login
    await page.goto('/workspace');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('Protected route', () => {
  test('unauthenticated access to /workspace redirects to login', async ({ page }) => {
    await page.goto('/workspace');
    await expect(page).toHaveURL(/\/login/);
  });

  test('unknown route redirects to login for unauthenticated user', async ({ page }) => {
    await page.goto('/some/unknown/path');
    await expect(page).toHaveURL(/\/login/);
  });
});
