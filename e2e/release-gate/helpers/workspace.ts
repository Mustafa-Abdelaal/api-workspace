/**
 * Workspace navigation helpers.
 * Wraps common sequences (select project, open endpoint, switch tab) so spec
 * files stay readable and selector changes only need fixing in one place.
 */

import type { Page } from '@playwright/test';

// ── Projects ──────────────────────────────────────────────────────────────────

export async function selectProject(page: Page, projectName: string): Promise<void> {
  await page.getByRole('button', { name: `Select project ${projectName}` }).click();
}

export async function expandProject(page: Page, projectName: string): Promise<void> {
  const row = page.getByRole('button', { name: `Select project ${projectName}` });
  await row.click(); // selects and auto-expands
}

export async function renameProject(page: Page, currentName: string, newName: string): Promise<void> {
  // Rename is triggered by double-clicking the project name span (no hover-reveal button)
  const row = page.getByRole('button', { name: `Select project ${currentName}` });
  await row.getByText(currentName).dblclick();
  await page.getByRole('textbox').fill(newName);
  await page.keyboard.press('Enter');
}

export async function deleteProject(page: Page, projectName: string): Promise<void> {
  const row = page.getByRole('button', { name: `Select project ${projectName}` });
  await row.hover();
  await page.getByRole('button', { name: `Delete ${projectName}` }).click();
  // Confirm delete in the inline confirm UI
  await page.getByRole('button', { name: 'Confirm delete' }).click();
}

// ── Endpoints ─────────────────────────────────────────────────────────────────

export async function openEndpoint(page: Page, method: string, path: string): Promise<void> {
  await page.getByRole('button', { name: `Open ${method} ${path}` }).click();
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

// ── Request panel sub-tabs ────────────────────────────────────────────────────

export async function openHeadersTab(page: Page): Promise<void> {
  await page.getByRole('tablist', { name: 'Request sections' }).getByRole('tab', { name: 'Headers' }).click();
}

export async function openBodyTab(page: Page): Promise<void> {
  await page.getByRole('tablist', { name: 'Request sections' }).getByRole('tab', { name: 'Body' }).click();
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

export async function switchVariableTab(page: Page, tab: 'Global' | 'Project' | 'Environments'): Promise<void> {
  await page.getByRole('tablist', { name: 'Variable scope' }).getByRole('tab', { name: tab }).click();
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
