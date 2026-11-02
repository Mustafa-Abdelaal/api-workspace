import { defineConfig, devices } from '@playwright/test';

// Default the API base URL to the Docker-mapped backend port.
// Override with API_BASE_URL env var when the backend runs elsewhere.
process.env.API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:8010/api';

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
 *
 * Without installing anything on the host: `docker compose run --rm e2e` (see README.md).
 */
export default defineConfig({
  testDir: './e2e',

  // Serialize across suites — release-gate failures should be immediately visible.
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: 1,
  timeout: 60_000,

  reporter: [
    ['list'],
    ['html', { outputFolder: 'e2e-report', open: 'never' }],
    ...(process.env.CI ? [['github'] as ['github']] : []),
  ],

  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },

  projects: [
    {
      // Playwright's own Chromium: what the Docker `e2e` service runs, and the choice for any machine
      // without Brave installed.
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Docker's default seccomp profile blocks Chromium's sandbox; keep it on everywhere else.
        launchOptions: {
          args: process.env.PLAYWRIGHT_NO_WEBSERVER ? ['--no-sandbox', '--disable-dev-shm-usage'] : [],
        },
      },
    },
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

  // The Docker `e2e` service reaches the already-running `frontend` service instead.
  webServer: process.env.PLAYWRIGHT_NO_WEBSERVER
    ? undefined
    : {
        command: 'npm run dev',
        cwd: './frontend',
        url: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5173',
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
