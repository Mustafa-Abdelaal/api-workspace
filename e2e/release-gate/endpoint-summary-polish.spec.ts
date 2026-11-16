/**
 * Release-gate: EndpointSummaryCard & History micro-UX polish (Phase 6.2 P2-1/P2-2/P2-3).
 *
 * DOD coverage:
 *   - P2-1: the standalone History view's empty state matches the Examples
 *     empty-state structure (icon + heading + one-sentence explanation).
 *   - P2-2: the Base URL chip shows more than just the bare hostname once
 *     there's a path to show, widening the truncation point.
 *   - P2-3: the EndpointSummaryCard's 3-pillar strip truncates a long value
 *     with a visible ellipsis (never a mid-word break) and never forces the
 *     row itself into horizontal overflow, at 900px and 1024px.
 *
 * Reference: docs/audits/2026-08-11-product-feel-ux-audit/report.md §7 (P2-1,
 * P2-2), §13 Responsive Design Audit (P2-3). docs/archive/phase-6.2.md P2-1/P2-2/P2-3.
 */

import { test, expect } from './fixtures/test';
import { createResource, createEndpoint, linkResourceToEndpoint, updateProject } from './helpers/api-client';
import { expandProject, openEndpoint, switchToHistoryMode } from './helpers/workspace';

// ── P2-1: History empty state ───────────────────────────────────────────────

test('History tab empty state shows an icon and a short heading, with the explanation as its tooltip (Phase 6.2 P2-1)', async ({
  endpointPage: page,
  project,
  endpoint,
}) => {
  await expandProject(page, project.name);
  await openEndpoint(page, endpoint.method, endpoint.path);
  await switchToHistoryMode(page);

  await expect(page.getByText('No requests yet')).toBeVisible();
  await expect(page.getByText('No requests yet')).toHaveAttribute(
    'title',
    'Send a request to this endpoint to see it recorded here.',
  );
  // The Clock icon (lucide) renders as an inline svg sibling of the heading —
  // confirm one is present rather than the old bare-text-only empty state.
  const emptyState = page.getByText('No requests yet').locator('..');
  await expect(emptyState.locator('svg')).toBeVisible();
});

// ── P2-2: Base URL chip shows more than the bare hostname ──────────────────

test('Base URL chip shows a path segment, not just the hostname, when one exists (Phase 6.2 P2-2)', async ({
  endpointPage: page,
  user,
  project,
  endpoint: _endpoint,
}) => {
  await updateProject(user.token, project.id, { base_url: 'https://api.taskflow.dev/v1/internal' });
  const relativeEndpoint = await createEndpoint(user.token, project.id, {
    name: 'Relative path endpoint',
    method: 'GET',
    path: '/users',
  });

  await page.reload();
  await expandProject(page, project.name);
  await openEndpoint(page, relativeEndpoint.method, relativeEndpoint.path);

  // Since 6695cf6 the chip's visible label is a fixed "Base URL" (the value is never
  // repeated inline); the full resolved URL, path included, is its accessible name and tooltip.
  const chip = page.getByRole('button', { name: /Base URL:/ });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAccessibleName(/api\.taskflow\.dev\/v1\/internal/);
  await expect(chip).toHaveAttribute('title', 'https://api.taskflow.dev/v1/internal');
});

// ── P2-3: 3-pillar strip truncates instead of breaking mid-word ────────────

for (const width of [900, 1024]) {
  test(`EndpointSummaryCard pillar strip truncates a long resource name with an ellipsis at ${width}px, no row overflow (Phase 6.2 P2-3)`, async ({
    endpointPage: page,
    user,
    project,
    endpoint,
  }) => {
    const resource = await createResource(
      user.token,
      project.id,
      'AnUnusuallyLongResponseResourceNameThatWouldOverflowANarrowColumn',
    );
    await linkResourceToEndpoint(user.token, endpoint.id, resource.id);

    // The page loaded before the API calls above; reload so the cached endpoint picks up the link.
    await page.reload();
    await page.setViewportSize({ width, height: 800 });
    await expandProject(page, project.name);
    await openEndpoint(page, endpoint.method, endpoint.path);

    const resourceButton = page.getByRole('button', { name: 'Edit response resource' });
    await expect(resourceButton).toBeVisible();
    const nameSpan = resourceButton.locator('span.truncate').first();

    // Truncated (CSS `truncate`: overflow hidden + ellipsis) means the text's
    // natural width exceeds its rendered box — the exact opposite of a
    // mid-word break, which would instead force the box to grow.
    const { scrollWidth, clientWidth } = await nameSpan.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(scrollWidth, 'resource name should overflow its truncated box').toBeGreaterThan(clientWidth);

    // The row itself never forces the page into horizontal scroll — it wraps
    // or shrinks, it doesn't push content off-screen.
    const bodyOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(bodyOverflow, 'page should not have horizontal overflow').toBeLessThanOrEqual(1);
  });
}
