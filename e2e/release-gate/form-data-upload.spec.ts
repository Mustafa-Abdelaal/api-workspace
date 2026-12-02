/**
 * Release-gate: file uploads, a Form-data body with a File row and a Binary body, through both send paths.
 *
 *   - A private host (a local echo server) is sent directly from the browser: the browser builds the
 *     FormData and its boundary itself, or sends the Binary file as it is.
 *   - A public host (httpbin) goes through POST /api/proxy/dispatch as a multipart upload, and the proxy
 *     forwards the file's bytes.
 *
 * Vitest stubs `fetch` and PHPUnit fakes `Http`; only a real browser and the rebuilt PHP image prove the
 * boundary, PHP's upload limits, the forwarded bytes and a Binary send's Content-Type (every new project
 * is seeded with a `Content-Type: application/json` default header, which the file's type must beat).
 */

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/test';
import { createEndpoint } from './helpers/api-client';
import { expandProject, openEndpoint, isDispatchRequest } from './helpers/workspace';

const FILE_NAME = 'face.png';
const FILE_BYTES = 'release-gate-file-bytes';

/** Opens the endpoint's Body tab in Form-data mode with a Text row `title` and a File row `face`. */
async function fillFormData(page: Page): Promise<void> {
  await page.getByRole('tablist', { name: 'Request sections' }).getByRole('tab', { name: 'Body' }).click();
  await page.getByRole('tablist', { name: 'Body input mode' }).getByRole('tab', { name: 'Form-data' }).click();

  await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByRole('combobox', { name: 'Row key' }).last().fill('title');
  await page.getByRole('combobox', { name: 'Row value' }).last().fill('Holiday');

  await page.getByRole('button', { name: 'Add file' }).click();
  await page.getByRole('combobox', { name: 'Row key' }).last().fill('face');
  await page.getByLabel('File for face').setInputFiles({
    name: FILE_NAME,
    mimeType: 'image/png',
    buffer: Buffer.from(FILE_BYTES),
  });
  await expect(page.getByText(FILE_NAME)).toBeVisible();
}

test('a Form-data send to a private host goes directly from the browser with the file and the field', async ({
  projectPage: page,
  user,
  project,
}) => {
  // A local echo server that allows the browser's cross-origin request and reports what it received.
  type Received = { contentType: string; hasTitleField: boolean; fileName: string | null; hasFileBytes: boolean };
  let received: Received | null = null;
  const server: Server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const seen: Received = {
        contentType: req.headers['content-type'] ?? '',
        hasTitleField: /name="title"\r\n\r\nHoliday\r\n/.test(raw),
        fileName: /name="face"; filename="([^"]*)"/.exec(raw)?.[1] ?? null,
        hasFileBytes: raw.includes(FILE_BYTES),
      };
      received = seen;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(seen));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const ep = await createEndpoint(user.token, project.id, {
      name: 'POST local upload',
      method: 'POST',
      path: `http://127.0.0.1:${port}/upload`,
    });
    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

    let dispatched = false;
    page.on('request', (req) => {
      if (isDispatchRequest(req.url())) dispatched = true;
    });

    await expandProject(page, project.name);
    await openEndpoint(page, ep.method, ep.path);
    await fillFormData(page);

    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
    await expect(page.getByLabel('Response status code')).toContainText('200');

    // What the server received is asserted here in Node, not read back from text the editor already shows.
    expect(received).toMatchObject({ hasTitleField: true, fileName: FILE_NAME, hasFileBytes: true });
    expect((received as Received | null)?.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(dispatched, 'a private host is sent directly, not through the proxy').toBe(false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('a Form-data send to a public host goes through the proxy as a multipart upload', async ({
  projectPage: page,
  user,
  project,
}) => {
  const ep = await createEndpoint(user.token, project.id, {
    name: 'POST httpbin upload',
    method: 'POST',
    path: 'https://httpbin.org/post',
  });
  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

  const dispatchTypes: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && isDispatchRequest(req.url())) dispatchTypes.push(req.headers()['content-type'] ?? '');
  });

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);
  await fillFormData(page);

  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
  await expect(page.getByLabel('Response status code')).toContainText('200');

  expect(
    dispatchTypes.some((t) => t.startsWith('multipart/form-data')),
    `Dispatch content types: ${dispatchTypes.join(', ')}`,
  ).toBe(true);
  // httpbin echoes the Text field under `form` and the file's bytes under `files`.
  // The quoted value appears only in the response; the editor's Text row shows it without quotes.
  await expect(page.getByText(/"Holiday"/).first()).toBeVisible();
  await expect(page.getByText(FILE_BYTES).first()).toBeVisible();
});

/** Opens the endpoint's Body tab in Binary mode and picks the file. */
async function pickBinaryFile(page: Page): Promise<void> {
  await page.getByRole('tablist', { name: 'Request sections' }).getByRole('tab', { name: 'Body' }).click();
  await page.getByRole('tablist', { name: 'Body input mode' }).getByRole('tab', { name: 'Binary' }).click();
  await page.getByLabel('Body file').setInputFiles({
    name: FILE_NAME,
    mimeType: 'image/png',
    buffer: Buffer.from(FILE_BYTES),
  });
  await expect(page.getByRole('button', { name: /^Content-Type image\/png\./ })).toBeVisible();
}

test('a Binary send to a private host goes directly from the browser with the file as the body', async ({
  projectPage: page,
  user,
  project,
}) => {
  type Received = { contentType: string; body: string };
  let received: Received | null = null;
  const server: Server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      received = { contentType: req.headers['content-type'] ?? '', body: Buffer.concat(chunks).toString('base64') };
      res.end('ok');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const ep = await createEndpoint(user.token, project.id, {
      name: 'POST local binary',
      method: 'POST',
      path: `http://127.0.0.1:${port}/upload`,
    });
    await page.reload();
    await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

    let dispatched = false;
    page.on('request', (req) => {
      if (isDispatchRequest(req.url())) dispatched = true;
    });

    await expandProject(page, project.name);
    await openEndpoint(page, ep.method, ep.path);
    await pickBinaryFile(page);

    await page.getByRole('button', { name: 'Send request' }).click();
    await page.getByLabel('Response status code').waitFor({ state: 'visible', timeout: 40_000 });
    await expect(page.getByLabel('Response status code')).toContainText('200');

    expect(received).toEqual({ contentType: 'image/png', body: Buffer.from(FILE_BYTES).toString('base64') });
    expect(dispatched, 'a private host is sent directly, not through the proxy').toBe(false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('a Binary send to a public host goes through the proxy with the file as the body', async ({
  projectPage: page,
  user,
  project,
}) => {
  const ep = await createEndpoint(user.token, project.id, {
    name: 'POST httpbin binary',
    method: 'POST',
    path: 'https://httpbin.org/post',
  });
  await page.reload();
  await page.getByRole('button', { name: 'Account menu' }).waitFor({ state: 'visible' });

  await expandProject(page, project.name);
  await openEndpoint(page, ep.method, ep.path);
  await pickBinaryFile(page);

  const dispatched = page.waitForResponse(
    (res) => res.request().method() === 'POST' && isDispatchRequest(res.url()),
    { timeout: 40_000 },
  );
  await page.getByRole('button', { name: 'Send request' }).click();

  // httpbin echoes a raw body under `data` and the headers it received under `headers`.
  const answer = (await (await dispatched).json()) as { status: number; body: string };
  expect(answer.status).toBe(200);
  const echoed = JSON.parse(answer.body) as { data: string; headers: Record<string, string> };
  expect(echoed.data).toBe(FILE_BYTES);
  expect(echoed.headers['Content-Type']).toBe('image/png');
});
