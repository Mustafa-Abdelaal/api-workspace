import { defineConfig, devices } from '@playwright/test';

const DEV_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5174';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,

  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],

  use: {
    baseURL: DEV_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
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
        executablePath: '/snap/bin/brave',
        channel: undefined,
        launchOptions: {
          args: [
            '--remote-debugging-port=9222',
            '--enable-precise-memory-info',
            '--no-sandbox',
            '--disable-dev-shm-usage',
          ],
        },
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        launchOptions: {
          args: [],
        },
      },
    },
  ],

  webServer: process.env.PLAYWRIGHT_NO_WEBSERVER
    ? undefined
    : {
        command: 'npm run dev',
        url: DEV_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
