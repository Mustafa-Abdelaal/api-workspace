import { defineConfig, devices } from '@playwright/test';

/**
 * Release-Gate Playwright config.
 *
 * This suite is intentionally separate from the frontend unit/integration tests
 * (frontend/playwright.config.ts). It validates business-critical workflows
 * end-to-end and is meant to block phase completion on any failure.
 *
 * Prerequisites before running:
 *   docker compose up -d
 *   docker compose exec app php artisan migrate:fresh --seed
 *   # frontend dev server starts automatically via webServer below
 */
export default defineConfig({
  testDir: './e2e',

  // Serialize across suites — release-gate failures should be immediately visible.
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  timeout: 45_000,

  reporter: [
    ['list'],
    ['html', { outputFolder: 'e2e-report', open: 'never' }],
    ...(process.env.CI ? [['github'] as ['github']] : []),
  ],

  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },

  projects: [
    {
      name: 'brave',
      use: {
        ...devices['Desktop Chrome'],
        channel: undefined,
        launchOptions: {
          executablePath: '/snap/bin/brave',
          args: ['--no-sandbox', '--disable-dev-shm-usage'],
        },
      },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
  ],

  webServer: {
    command: 'npm run dev',
    cwd: './frontend',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
