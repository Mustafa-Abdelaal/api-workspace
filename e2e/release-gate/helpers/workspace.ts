/**
 * Workspace navigation helpers.
 * Wraps common sequences (select project, open endpoint, switch tab) so spec
 * files stay readable and selector changes only need fixing in one place.
 */

import type { Locator, Page } from '@playwright/test';

// ── Projects ──────────────────────────────────────────────────────────────────

// The sidebar shows one project at a time; its header is a switcher listing every project.

/** The switcher button, whichever project it shows (or "Choose project" while none is selected). */
export function projectSwitcher(page: Page): Locator {
  return page.getByRole('button', { name: /^Switch project/ });
}

/** The switcher while it shows `projectName`, the project the sidebar is on. */
export function currentProject(page: Page, projectName: string): Locator {
  return page.getByRole('button', { name: `Switch project, current ${projectName}` });
}

export async function selectProject(page: Page, projectName: string): Promise<void> {
  if (await currentProject(page, projectName).isVisible()) return;
  await projectSwitcher(page).click();
  await page.getByRole('menuitem', { name: projectName }).click();
  await currentProject(page, projectName).waitFor({ state: 'visible' });
}

/** Waits for the project list to load, then puts the sidebar on `projectName`. */
export async function waitForProject(page: Page, projectName: string, timeout = 10_000): Promise<void> {
  await projectSwitcher(page).or(page.getByRole('button', { name: 'New project' })).first().waitFor({ state: 'visible', timeout });
  await selectProject(page, projectName);
}

export const expandProject = selectProject;

/** Opens the inline "New project" input: the "+" of an empty workspace, else the switcher's entry. */
export async function startNewProject(page: Page): Promise<void> {
  const plus = page.getByRole('button', { name: 'New project' });
  if (await plus.isVisible()) {
    await plus.click();
    return;
  }
  await projectSwitcher(page).click();
  await page.getByRole('menuitem', { name: 'New project' }).click();
}

export async function renameProject(page: Page, currentName: string, newName: string): Promise<void> {
  await selectProject(page, currentName);
  await page.getByRole('button', { name: `More actions for ${currentName}` }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.getByRole('textbox', { name: 'Project name' }).fill(newName);
  await page.keyboard.press('Enter');
}

export async function deleteProject(page: Page, projectName: string): Promise<void> {
  await selectProject(page, projectName);
  await page.getByRole('button', { name: `More actions for ${projectName}` }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  // Confirm in the dialog (enabled once it has counted what goes with the project)
  await page.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
}

// ── Endpoints ─────────────────────────────────────────────────────────────────

export async function openEndpoint(page: Page, method: string, path: string): Promise<void> {
  await page.getByRole('treeitem', { name: `Open ${method} ${path}` }).click();
}

// ── View modes (Run / Schema / Examples) ─────────────────────────────────────

export async function switchToRunMode(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Run' }).click();
}

export async function switchToSchemaMode(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Schema' }).click();
}

export async function switchToExamplesMode(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Examples' }).click();
}

export async function switchToHistoryMode(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'History' }).click();
}

// ── Request panel sub-tabs ────────────────────────────────────────────────────

export async function openHeadersTab(page: Page): Promise<void> {
  await page.getByRole('tablist', { name: 'Request sections' }).getByRole('tab', { name: 'Headers' }).click();
}

// Body defaults to Form mode; every caller of openBodyTab wants the raw JSON
// textarea (`getByLabel('Request body', { exact: true })` — only `JsonBodyEditor`'s
// textarea; its Readable | JSON toggle is "Request body view"),
// so switch to Raw as part of opening the tab.
export async function openBodyTab(page: Page): Promise<void> {
  await page.getByRole('tablist', { name: 'Request sections' }).getByRole('tab', { name: 'Body' }).click();
  await page.getByRole('tablist', { name: 'Body input mode' }).getByRole('tab', { name: 'Raw' }).click();
}

export async function openExtractionsTab(page: Page): Promise<void> {
  await page.getByRole('tablist', { name: 'Request sections' }).getByRole('tab', { name: 'Extractions' }).click();
}

// ── Variables panel ───────────────────────────────────────────────────────────

export async function openVariablesPanel(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Toggle variables panel' }).click();
  await page.getByRole('complementary', { name: 'Variables' }).waitFor({ state: 'visible' });
}

export async function closeVariablesPanel(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Close variables panel' }).click();
}

// Environments live in the Project tab (Phase 6.1 merged the old Environments tab into it).
export async function switchVariableTab(page: Page, tab: 'Global' | 'Project'): Promise<void> {
  await page.getByRole('tablist', { name: 'Variable scope' }).getByRole('tab', { name: tab }).click();
}

/** Expands one environment's variable list in the Variables panel's Project tab. */
export async function expandEnvironment(page: Page, envName: string): Promise<void> {
  const activateToggle = page.getByRole('button', { name: new RegExp(`^(Activate|Deactivate) ${escapeRegExp(envName)}$`) });
  await activateToggle.locator('..').getByRole('button', { name: 'Expand' }).click();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ── Environment ───────────────────────────────────────────────────────────────

export async function selectEnvironment(page: Page, envName: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Active environment' }).click();
  await page.getByRole('option', { name: envName }).click();
}

export async function clearEnvironment(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: 'Active environment' }).click();
  await page.getByRole('option', { name: 'No Environment' }).click();
}

// ── Proxied execution routing ────────────────────────────────────────────────
// The browser build has no CORS escape hatch, so execution always relays
// through POST /api/proxy/dispatch (docs/rules/architecture.md — Phase 5.8's
// sanctioned exception). The browser's own network stack never sees the
// resulting outbound call to the target host directly — it's made server-side
// — so tests must inspect the *dispatch request's body* for the fully-resolved
// target URL rather than intercepting a direct browser→target request.
//
// Matched by pathname, not full origin: the frontend calls the relative path
// `/api/proxy/dispatch` (Vite's dev proxy forwards it to the backend port
// server-side), so the browser-visible request URL's origin is always the
// frontend's own origin — never the backend's — regardless of dev port config.

const DISPATCH_PATH = '/api/proxy/dispatch';

function pathnameOf(url: string): string | null {
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
}

/** True for any request to this app's own Laravel API (same-origin `/api/*`). */
export function isApiRequest(url: string): boolean {
  return (pathnameOf(url) ?? '').startsWith('/api/');
}

/** True for the single sanctioned execution-relay endpoint. */
export function isDispatchRequest(url: string): boolean {
  return pathnameOf(url) === DISPATCH_PATH;
}

/**
 * True for the per-endpoint History write (Phase 6.2 P1-9): after a send completes, the
 * client POSTs the finished request/response pair to `/api/endpoints/{id}/history` to be
 * stored. It carries a result, not a flight, so it is not execution traffic.
 */
export function isHistoryRecordRequest(method: string, url: string): boolean {
  return method === 'POST' && /^\/api\/endpoints\/[^/]+\/history$/.test(pathnameOf(url) ?? '');
}

/**
 * Starts listening for POST /api/proxy/dispatch calls and returns a live array
 * of the fully-resolved target URLs from each dispatch's request body — the
 * proxied equivalent of intercepting `page.on('request')` for a direct call.
 */
export function captureDispatchedUrls(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST' || !isDispatchRequest(req.url())) return;
    try {
      const body = req.postDataJSON() as { url?: string } | null;
      if (body?.url) urls.push(body.url);
    } catch {
      // Non-JSON body — not a dispatch payload we care about.
    }
  });
  return urls;
}
