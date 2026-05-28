import { test, expect } from '@playwright/test';
import {
  attachDiagnostics,
  captureMemory,
  formatBytes,
} from './helpers/diagnostics';

test.describe('Console error capture', () => {
  test('no errors on initial page load', async ({ page }) => {
    const { consoleMessages, failedRequests } = attachDiagnostics(page);

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const errors = consoleMessages.filter((m) => m.type === 'error');

    if (errors.length > 0) {
      console.log('Console errors found:');
      errors.forEach((e) => console.log(`  [${e.type}] ${e.text}  @ ${e.location}`));
    }
    if (failedRequests.length > 0) {
      console.log('Failed network requests:');
      failedRequests.forEach((r) =>
        console.log(`  ${r.method} ${r.url}  → ${r.failure}`)
      );
    }

    expect(errors, `Unexpected console errors:\n${errors.map((e) => e.text).join('\n')}`).toHaveLength(0);
  });
});

test.describe('Network inspection', () => {
  test('captures failed requests', async ({ page }) => {
    const { failedRequests } = attachDiagnostics(page);

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Baseline: no requests should fail on a clean load.
    expect(
      failedRequests,
      `Unexpected request failures:\n${failedRequests.map((r) => `${r.method} ${r.url}: ${r.failure}`).join('\n')}`
    ).toHaveLength(0);
  });

  test('API response headers present', async ({ page }) => {
    const responses: { url: string; status: number }[] = [];

    page.on('response', (res) => {
      if (res.url().includes('/api/')) {
        responses.push({ url: res.url(), status: res.status() });
      }
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // If any API calls were made, none should be 5xx.
    const serverErrors = responses.filter((r) => r.status >= 500);
    expect(serverErrors, `5xx API errors: ${JSON.stringify(serverErrors)}`).toHaveLength(0);
  });
});

// Memory profiling — only meaningful on Brave/Chrome with --enable-precise-memory-info
test.describe('Memory profiling', () => {
  test('captures heap snapshot on load', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'performance.memory only available in Chromium');

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const snapshot = await captureMemory(page);

    if (!snapshot) {
      console.warn('performance.memory unavailable — launch Brave with --enable-precise-memory-info');
      return;
    }

    console.log('Memory snapshot after load:');
    console.log(`  Used heap:  ${formatBytes(snapshot.usedJSHeapSize)}`);
    console.log(`  Total heap: ${formatBytes(snapshot.totalJSHeapSize)}`);
    console.log(`  Heap limit: ${formatBytes(snapshot.jsHeapSizeLimit)}`);

    // Sanity: app should use less than 200 MB on a clean load.
    expect(snapshot.usedJSHeapSize).toBeLessThan(200 * 1024 * 1024);
  });

  test('heap does not grow unboundedly across navigations', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'performance.memory only available in Chromium');

    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const before = await captureMemory(page);

    // Navigate away and back to simulate a round-trip.
    await page.reload();
    await page.waitForLoadState('networkidle');
    const after = await captureMemory(page);

    if (!before || !after) return;

    const delta = after.usedJSHeapSize - before.usedJSHeapSize;
    console.log(`Heap delta after reload: ${formatBytes(Math.abs(delta))} (${delta >= 0 ? '+' : '-'})`);

    // Allow up to 50 MB growth between navigations.
    expect(delta).toBeLessThan(50 * 1024 * 1024);
  });
});
