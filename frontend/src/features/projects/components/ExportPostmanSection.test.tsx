import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse, delay } from 'msw'
import { ExportPostmanSection } from './ExportPostmanSection'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser } from '@/test/handlers'
import type { Project } from '@/types/project'

const API = 'http://localhost:8000/api'
const PROJECT_ID = '01JRTEST00000000PROJECT01'
const TS = '2026-01-01T00:00:00.000000Z'

const project: Project = {
  id: PROJECT_ID,
  name: 'Shop API',
  description: null,
  base_url: 'https://api.example.com',
  default_auth_type: 'none',
  default_auth_config: null,
  my_role: 'qa',
  my_can_edit: false,
  member_count: 2,
  is_verified: false,
  created_at: TS,
  updated_at: TS,
}

const endpoint = {
  id: 'e1', project_id: PROJECT_ID, folder_id: null, order: 0, resource_id: null, request_schema_id: null,
  method: 'GET', path: '/users', name: 'List users', description: null, auth_type: 'inherit', auth_config: null,
  query_params: null, headers: null, path_params: null, body: null, body_mode: null, created_at: TS, updated_at: TS,
}

function useProjectData({ failEndpoints = false, slow = false } = {}) {
  server.use(
    http.get(`${API}/projects/:projectId/folders`, () => HttpResponse.json({ data: [] })),
    http.get(`${API}/projects/:projectId/endpoints`, async () => {
      if (slow) await delay('infinite')
      return failEndpoints
        ? HttpResponse.json({ message: 'Server exploded' }, { status: 500 })
        : HttpResponse.json({ data: [endpoint] })
    }),
    http.get(`${API}/projects/:projectId/variables`, () =>
      HttpResponse.json({ data: [{ id: 'v1', project_id: PROJECT_ID, key: 'secret', value: 's3cret', created_at: TS, updated_at: TS }] }),
    ),
    http.get(`${API}/projects/:projectId/environments`, () =>
      HttpResponse.json({ data: ['dev', 'prod'].map((id) => ({ id, project_id: PROJECT_ID, name: id, is_active: id === 'dev', created_at: TS, updated_at: TS })) }),
    ),
    http.get(`${API}/environments/:envId/variables`, ({ params }) =>
      HttpResponse.json({
        data: [
          { id: `${String(params.envId)}-token`, environment_id: params.envId, key: 'token', value: `${String(params.envId)}-t0k3n`, created_at: TS, updated_at: TS },
          { id: `${String(params.envId)}-secret`, environment_id: params.envId, key: 'Secret', value: 'env-value', created_at: TS, updated_at: TS },
        ],
      }),
    ),
    http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
  )
}

let savedBlobs: Blob[] = []
let clickedDownloads: string[] = []

async function savedCollection() {
  expect(savedBlobs).toHaveLength(1)
  return JSON.parse(await savedBlobs[0].text()) as { item: Array<{ name: string }>; variable: Array<{ key: string; value: string }> }
}

describe('ExportPostmanSection', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: mockToken, user: mockUser })
    savedBlobs = []
    clickedDownloads = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      savedBlobs.push(blob as Blob)
      return 'blob:export'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clickedDownloads.push(this.download)
    })
  })

  afterEach(() => vi.restoreAllMocks())

  it('downloads the collection without variable values by default, for a member who cannot edit', async () => {
    useProjectData()
    renderWithProviders(<ExportPostmanSection project={project} />)

    expect(screen.getByRole('checkbox', { name: 'Include variable values' })).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Export Postman collection' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Downloaded Shop API.postman_collection.json (1 endpoint).')
    expect(clickedDownloads).toEqual(['Shop API.postman_collection.json'])
    const collection = await savedCollection()
    expect(collection.item.map((i) => i.name)).toEqual(['List users'])
    // Environment variables go out by name only, once each; `Secret` is already exported as a project variable.
    expect(collection.variable).toEqual([
      { key: 'baseUrl', value: 'https://api.example.com' },
      { key: 'secret', value: '' },
      { key: 'token', value: '' },
    ])
  })

  it('includes variable values when the box is ticked (via its label)', async () => {
    useProjectData()
    renderWithProviders(<ExportPostmanSection project={project} />)

    await userEvent.click(screen.getByText('Include variable values'))
    expect(screen.getByRole('checkbox', { name: 'Include variable values' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Export Postman collection' }))

    await screen.findByRole('status')
    const { variable } = await savedCollection()
    expect(variable).toContainEqual({ key: 'secret', value: 's3cret' })
    // Environment values never leave, even with the box ticked.
    expect(variable).toContainEqual({ key: 'token', value: '' })
  })

  it('shows the pending state while the project loads', async () => {
    useProjectData({ slow: true })
    renderWithProviders(<ExportPostmanSection project={project} />)

    await userEvent.click(screen.getByRole('button', { name: 'Export Postman collection' }))
    expect(await screen.findByRole('button', { name: 'Exporting…' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Include variable values' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('reports a failed load and downloads nothing', async () => {
    useProjectData({ failEndpoints: true })
    renderWithProviders(<ExportPostmanSection project={project} />)

    await userEvent.click(screen.getByRole('button', { name: 'Export Postman collection' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the project to export")
    await waitFor(() => expect(screen.getByRole('button', { name: 'Export Postman collection' })).toBeEnabled())
    expect(savedBlobs).toHaveLength(0)
    expect(clickedDownloads).toHaveLength(0)
  })
})
