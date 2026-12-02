import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockProjects, mockUser } from '@/test/handlers'
import { ImportPreviewDialog } from './ImportPreviewDialog'
import type { OpenApiImportResult } from '@/types/openApiImport'
import { playEffect } from '@/lib/sakuga'

vi.mock('@/lib/sakuga', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sakuga')>()),
  playEffect: vi.fn(() => Promise.resolve()),
}))

const importDoneCalls = () => vi.mocked(playEffect).mock.calls.filter((call) => call[1] === 'import-done')

const API = 'http://localhost:8000/api'

const SPEC = {
  openapi: '3.1.0',
  info: { title: 'ISupply RX', version: '0.0.1' },
  paths: {
    '/{tenant}/api/v1/customers': { get: { responses: {} }, post: { responses: {} } },
    '/api/health': { get: { responses: {} } },
  },
  components: { schemas: { CustomerResource: { type: 'object' } } },
}

const NEW_PROJECT_ID = '01JRTEST0000000PROJOPENAPI'

function result(overrides: Partial<OpenApiImportResult> = {}): OpenApiImportResult {
  return {
    status: 'dry_run',
    environment: null,
    summary: { added: 2, changed: 1, removed: 0, unchanged: 0, deleted: 0, detached_steps: 0 },
    changes: [
      { key: 'GET /{}/api/v1/customers', change: 'added', name: 'Customers index' },
      { key: 'POST /{}/api/v1/customers', change: 'added', name: 'Create customer' },
      { key: 'GET /api/health', change: 'changed', name: 'Health' },
    ],
    deleted: [],
    detached_steps: [],
    refused: null,
    would_be_refused: false,
    warnings: [],
    project_id: null,
    ...overrides,
  }
}

function openApiFile(content: unknown = { dry_run: false, spec: SPEC }): File[] {
  return [new File([JSON.stringify(content)], 'postboy-payload.json', { type: 'application/json' })]
}

function renderDialog(files: File[] = openApiFile()) {
  const onOpenChange = vi.fn()
  const rendered = renderWithProviders(<ImportPreviewDialog open onOpenChange={onOpenChange} initialFiles={files} />)
  return { ...rendered, onOpenChange }
}

let requests: { url: string; body: Record<string, unknown> }[]

beforeEach(() => {
  resetUIStore()
  useAuthStore.setState({ token: 'test-token', user: mockUser })
  requests = []
  server.use(
    http.get(`${API}/projects`, () =>
      HttpResponse.json({
        data: [mockProjects[0], { ...mockProjects[0], id: '01JRTEST00000PROJREADONLY', name: 'Read-only API', my_can_edit: false }],
      }),
    ),
    http.post(`${API}/openapi-import`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      requests.push({ url: request.url, body })
      return HttpResponse.json({
        data: body.dry_run ? result() : result({ status: 'applied', project_id: NEW_PROJECT_ID }),
      })
    }),
    http.post(`${API}/projects/:projectId/openapi-import`, async ({ request, params }) => {
      const body = (await request.json()) as Record<string, unknown>
      requests.push({ url: request.url, body })
      // Override resets the three endpoints the project already has, so the import applies.
      return HttpResponse.json({
        data: result({
          status: body.dry_run ? 'dry_run' : body.override ? 'applied' : 'unchanged',
          summary: { added: 0, changed: 0, removed: 0, unchanged: 3, deleted: 0, detached_steps: 0 },
          changes: [],
          project_id: params.projectId as string,
        }),
      })
    }),
  )
})

describe('OpenAPI file import', () => {
  it('routes an OpenAPI file to the OpenAPI dialog and summarizes the document', async () => {
    renderDialog()

    expect(await screen.findByText('Import OpenAPI Document')).toBeInTheDocument()
    expect(screen.getByText('ISupply RX')).toBeInTheDocument()
    expect(screen.getByText('· OpenAPI 3.1.0')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue('ISupply RX')
    expect(screen.queryByText('Import Postman Collection')).not.toBeInTheDocument()
  })

  it('also accepts a bare OpenAPI document', async () => {
    renderDialog(openApiFile(SPEC))
    expect(await screen.findByText('Import OpenAPI Document')).toBeInTheDocument()
  })

  it('shows a loading state while the dry run runs, then the preview', async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    server.use(
      http.post(`${API}/openapi-import`, async () => {
        await held
        return HttpResponse.json({ data: result() })
      }),
    )
    renderDialog()

    expect(await screen.findByText('Checking the file against the project…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()

    release()
    expect(await screen.findByRole('region', { name: 'New endpoints' })).toBeInTheDocument()
    expect(screen.queryByText('Checking the file against the project…')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled()
  })

  it('needs a project name that is not blank to import into a new project', async () => {
    const user = userEvent.setup()
    renderDialog()
    // Queried each time: the Postman dialog's button is on screen until the file is recognized.
    const importButton = () => screen.getByRole('button', { name: 'Import' })
    await waitFor(() => expect(importButton()).not.toBeDisabled())
    const name = screen.getByRole('textbox', { name: 'Project name' })

    await user.clear(name)
    expect(importButton()).toBeDisabled()
    await user.type(name, '   ')
    expect(importButton()).toBeDisabled()
    await user.type(name, 'RX')
    expect(importButton()).not.toBeDisabled()
  })

  it('shows the import in flight and cannot be closed until it ends', async () => {
    vi.mocked(playEffect).mockClear()
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    server.use(
      http.post(`${API}/openapi-import`, async () => {
        await held
        return HttpResponse.json({ data: result({ status: 'applied', project_id: NEW_PROJECT_ID }) })
      }),
    )

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(await screen.findByText('Importing…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(onOpenChange).not.toHaveBeenCalled()

    expect(importDoneCalls()).toHaveLength(0)
    release()
    expect(await screen.findByText('Import complete')).toBeInTheDocument()
    await waitFor(() => expect(importDoneCalls()).toHaveLength(1))
  })

  it('previews the dry run as a list grouped by change', async () => {
    renderDialog()

    const added = await screen.findByRole('region', { name: 'New endpoints' })
    expect(within(added).getByText('New · 2')).toBeInTheDocument()
    expect(within(added).getByText('Customers index')).toBeInTheDocument()
    // GET and POST share the path; each row shows the path as written in the file.
    expect(within(added).getAllByText('/{tenant}/api/v1/customers')).toHaveLength(2)
    expect(screen.queryByText('/{}/api/v1/customers')).not.toBeInTheDocument()
    const updated = screen.getByRole('region', { name: 'Updated endpoints' })
    expect(within(updated).getByText('Health')).toBeInTheDocument()
    expect(requests[0].body).toEqual({ spec: SPEC, dry_run: true, override: true, name: 'ISupply RX' })
  })

  it('falls back to the key\'s path when the spec has no such path', async () => {
    server.use(
      http.post(`${API}/openapi-import`, async () => {
        return HttpResponse.json({
          data: result({
            changes: [{ key: 'GET /{}/gone', change: 'added', name: 'Gone' }],
            summary: { added: 1, changed: 0, removed: 0, unchanged: 0, deleted: 0, detached_steps: 0 },
          }),
        })
      }),
    )
    renderDialog()

    const added = await screen.findByRole('region', { name: 'New endpoints' })
    expect(within(added).getByText('Gone')).toBeInTheDocument()
    expect(within(added).getByText('/{}/gone')).toBeInTheDocument()
  })

  it('imports into a new project and selects it', async () => {
    const user = userEvent.setup()
    renderDialog()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    await user.clear(screen.getByRole('textbox', { name: 'Project name' }))
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), 'RX')
    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(await screen.findByText('Import complete')).toBeInTheDocument()
    expect(requests.at(-1)?.body).toEqual({ spec: SPEC, dry_run: false, override: true, name: 'RX' })
    expect(screen.queryByRole('checkbox', { name: 'Override my edits' })).not.toBeInTheDocument()
    expect(useUIStore.getState().selectedProjectId).toBe(NEW_PROJECT_ID)
    // The project name isn't part of the preview's key, so typing didn't re-run the dry run.
    expect(requests.filter((r) => r.body.dry_run === true)).toHaveLength(1)
  })

  it('previews against an existing project and offers only projects the user may edit', async () => {
    const user = userEvent.setup()
    renderDialog()

    await screen.findByText('Import OpenAPI Document')
    await user.click(screen.getByRole('combobox', { name: 'Destination' }))
    await user.click(await screen.findByRole('option', { name: 'Import into existing project' }))
    expect(screen.getByText('Select a project to see what the import will change in it.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()

    await user.click(screen.getByRole('combobox', { name: 'Existing project' }))
    expect(screen.queryByRole('option', { name: 'Read-only API' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('option', { name: mockProjects[0].name }))

    // Override is on by default: the endpoints the file didn't change are reset too. The choice
    // shows once the project's integrations are known.
    expect(await screen.findByRole('checkbox', { name: 'Override my edits' })).toBeChecked()
    expect(
      await screen.findByText("Override is on: 3 endpoints the file didn't change will be reset to it too, discarding any edits made in Postboy."),
    ).toBeInTheDocument()
    expect(screen.queryByText('Nothing to change: every endpoint in this file already matches the project.')).not.toBeInTheDocument()
    expect(requests.at(-1)?.url).toBe(`${API}/projects/${mockProjects[0].id}/openapi-import`)
    expect(requests.at(-1)?.body).toEqual({ spec: SPEC, dry_run: true, override: true })

    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByText('Import complete')).toBeInTheDocument()
    expect(screen.getByText("3 endpoints the file didn't change were reset to it too.")).toBeInTheDocument()
    expect(requests.at(-1)?.body).toEqual({ spec: SPEC, dry_run: false, override: true })
  })

  it('keeps edits when Override is turned off', async () => {
    vi.mocked(playEffect).mockClear()
    const user = userEvent.setup()
    renderDialog()

    await screen.findByText('Import OpenAPI Document')
    await user.click(screen.getByRole('combobox', { name: 'Destination' }))
    await user.click(await screen.findByRole('option', { name: 'Import into existing project' }))
    await user.click(screen.getByRole('combobox', { name: 'Existing project' }))
    await user.click(await screen.findByRole('option', { name: mockProjects[0].name }))
    await screen.findByText(/Override is on/)

    await user.click(screen.getByRole('checkbox', { name: 'Override my edits' }))

    expect(await screen.findByText('Nothing to change: every endpoint in this file already matches the project.')).toBeInTheDocument()
    expect(screen.queryByText(/Override is on/)).not.toBeInTheDocument()
    expect(requests.at(-1)?.body).toEqual({ spec: SPEC, dry_run: true, override: false })

    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByText('Already up to date')).toBeInTheDocument()
    expect(importDoneCalls()).toHaveLength(0)
    expect(requests.at(-1)?.body).toEqual({ spec: SPEC, dry_run: false, override: false })
  })

  it('offers no Override choice for a project with an integration and sends the default', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/integrations`, () =>
        HttpResponse.json({
          data: [{
            id: '01JRTEST000000INTEGRATION1',
            project_id: mockProjects[0].id,
            key: 'pms',
            token_last_four: 'wxyz',
            last_synced_at: null,
            last_status: null,
            last_summary: null,
            last_source: null,
            last_error: null,
            created_at: '2026-09-28T00:00:00.000000Z',
            updated_at: '2026-09-28T00:00:00.000000Z',
          }],
        }),
      ),
    )
    const user = userEvent.setup()
    renderDialog()

    await screen.findByText('Import OpenAPI Document')
    await user.click(screen.getByRole('combobox', { name: 'Destination' }))
    await user.click(await screen.findByRole('option', { name: 'Import into existing project' }))
    await user.click(screen.getByRole('combobox', { name: 'Existing project' }))
    await user.click(await screen.findByRole('option', { name: mockProjects[0].name }))

    expect(await screen.findByText(/This project syncs from code, so the endpoints in this file are managed by sync/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Override my edits' })).not.toBeInTheDocument()
    // An override resets nothing people can edit here, so no reset warning either.
    expect(await screen.findByText('Nothing to change: every endpoint in this file already matches the project.')).toBeInTheDocument()
    expect(screen.queryByText(/Override is on/)).not.toBeInTheDocument()
    expect(requests.at(-1)?.body).toEqual({ spec: SPEC, dry_run: true, override: true })

    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByText('Import complete')).toBeInTheDocument()
    expect(screen.queryByText(/were reset to it too/)).not.toBeInTheDocument()
    expect(requests.at(-1)?.body).toEqual({ spec: SPEC, dry_run: false, override: true })
  })

  it('shows why a file cannot be imported when the dry run is rejected', async () => {
    server.use(
      http.post(`${API}/openapi-import`, () =>
        HttpResponse.json(
          { message: 'The given data was invalid.', errors: { spec: ['The spec must have a paths object.'] } },
          { status: 422 },
        ),
      ),
    )
    renderDialog()

    expect(await screen.findByText("The file can't be imported")).toBeInTheDocument()
    expect(screen.getByText('The spec must have a paths object.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  })

  it('checks the file again after a failed dry run', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API}/openapi-import`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 }), { once: true }),
    )
    renderDialog()

    expect(await screen.findByText('Server Error')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Check again' }))

    expect(await screen.findByRole('region', { name: 'New endpoints' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled()
  })

  it('shows an import failure and lets the user retry', async () => {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    server.use(
      http.post(`${API}/openapi-import`, () =>
        HttpResponse.json({ message: 'The import could not be applied.' }, { status: 500 }),
      ),
    )

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(await screen.findByText('Import failed')).toBeInTheDocument()
    expect(screen.getByText('The import could not be applied.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(screen.getByRole('button', { name: 'Import' })).toBeInTheDocument()
  })
})
