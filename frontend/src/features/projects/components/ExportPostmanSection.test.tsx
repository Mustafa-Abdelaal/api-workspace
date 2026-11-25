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
  is_official: false,
  owner_name: 'Test User',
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
      HttpResponse.json({
        data: ['dev', 'prod', 'local'].map((id) => ({
          id, project_id: PROJECT_ID, name: id, is_active: id === 'dev', is_local: id === 'local', expires_at: null, created_at: TS, updated_at: TS,
        })),
      }),
    ),
    http.get(`${API}/environments/:envId/variables`, ({ params }) =>
      HttpResponse.json({
        data: [
          { id: `${String(params.envId)}-token`, environment_id: params.envId, key: 'token', value: `${String(params.envId)}-t0k3n`, created_at: TS, updated_at: TS },
          { id: `${String(params.envId)}-secret`, environment_id: params.envId, key: 'Secret', value: 'env-value', created_at: TS, updated_at: TS },
          { id: `${String(params.envId)}-version`, environment_id: params.envId, key: 'apiVersion', value: 'v2', created_at: TS, updated_at: TS },
        ],
      }),
    ),
    http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
  )
}

let savedBlobs: Blob[] = []
let clickedDownloads: string[] = []

const DOWNLOADED_FILES = ['Shop API.postman_collection.json', 'dev.postman_environment.json', 'prod.postman_environment.json']

interface SavedEnvironment {
  name: string
  values: Array<{ key: string; value: string; type: string }>
}

async function savedFiles() {
  expect(savedBlobs).toHaveLength(3)
  const [collection, ...environments] = await Promise.all(savedBlobs.map(async (blob) => JSON.parse(await blob.text()) as unknown))
  return {
    collection: collection as { item: Array<{ name: string }>; variable: Array<{ key: string; value: string }> },
    environments: environments as SavedEnvironment[],
  }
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

  it('downloads the collection and a file per shared environment without values by default, for a member who cannot edit', async () => {
    useProjectData()
    renderWithProviders(<ExportPostmanSection project={project} />)

    expect(screen.getByRole('checkbox', { name: 'Include values' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('checkbox', { name: 'Include credentials' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Export Postman collection' }))

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Downloaded Shop API.postman_collection.json (1 endpoint) and 2 environment files (dev, prod).',
    )
    // The viewer's private local environment stays out.
    expect(clickedDownloads).toEqual(DOWNLOADED_FILES)
    const { collection, environments } = await savedFiles()
    expect(collection.item.map((i) => i.name)).toEqual(['List users'])
    // Environment variables go out by name, once each; `Secret` is already exported as a project variable.
    expect(collection.variable).toEqual([
      { key: 'baseUrl', value: 'https://api.example.com' },
      { key: 'secret', value: '' },
      { key: 'token', value: '' },
      { key: 'apiVersion', value: '' },
    ])
    expect(environments.map((e) => e.name)).toEqual(['dev', 'prod'])
    expect(environments[0].values).toEqual([
      { key: 'token', value: '', type: 'secret', enabled: true },
      { key: 'Secret', value: '', type: 'secret', enabled: true },
      { key: 'apiVersion', value: '', type: 'default', enabled: true },
    ])
  })

  it('includes values when the box is ticked (via its label), credentials only with the second box', async () => {
    useProjectData()
    renderWithProviders(<ExportPostmanSection project={project} />)

    await userEvent.click(screen.getByText('Include values'))
    expect(screen.getByRole('checkbox', { name: 'Include values' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Export Postman collection' }))

    await screen.findByRole('status')
    const first = await savedFiles()
    expect(first.collection.variable).toContainEqual({ key: 'secret', value: '' })
    // The same value in every environment goes in the collection too.
    expect(first.collection.variable).toContainEqual({ key: 'apiVersion', value: 'v2' })
    expect(first.environments[1].values.map((v) => v.value)).toEqual(['', '', 'v2'])

    savedBlobs = []
    await userEvent.click(screen.getByText('Include credentials'))
    expect(screen.getByRole('checkbox', { name: 'Include credentials' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Export Postman collection' }))

    await waitFor(() => expect(savedBlobs).toHaveLength(3))
    const second = await savedFiles()
    expect(second.collection.variable).toContainEqual({ key: 'secret', value: 's3cret' })
    // A credential's value differs per environment, so it stays in the environment files.
    expect(second.collection.variable).toContainEqual({ key: 'token', value: '' })
    expect(second.environments[1].values.map((v) => v.value)).toEqual(['prod-t0k3n', 'env-value', 'v2'])
  })

  it('clears Include credentials when values are turned off, so ticking values again leaves credentials out', async () => {
    renderWithProviders(<ExportPostmanSection project={project} />)
    const credentials = () => screen.getByRole('checkbox', { name: 'Include credentials' })
    expect(screen.getByRole('button', { name: 'About include credentials' })).toHaveAccessibleDescription(
      /^Needs Include values\./,
    )

    await userEvent.click(screen.getByText('Include values'))
    await userEvent.click(screen.getByText('Include credentials'))
    expect(credentials()).toHaveAttribute('aria-checked', 'true')

    await userEvent.click(screen.getByText('Include values'))
    await userEvent.click(screen.getByText('Include values'))
    expect(credentials()).toHaveAttribute('aria-checked', 'false')
  })

  it('shows the pending state while the project loads', async () => {
    useProjectData({ slow: true })
    renderWithProviders(<ExportPostmanSection project={project} />)

    await userEvent.click(screen.getByRole('button', { name: 'Export Postman collection' }))
    expect(await screen.findByRole('button', { name: 'Exporting…' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Include values' })).toHaveAttribute('aria-disabled', 'true')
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

  it('keeps "What is included?" closed on first open, then shows its bullets', async () => {
    useProjectData()
    renderWithProviders(<ExportPostmanSection project={project} />)

    const disclosure = screen.getByRole('button', { name: 'What is included?' })
    expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)

    await userEvent.click(disclosure)
    expect(disclosure).toHaveAttribute('aria-expanded', 'true')
    const bullets = await screen.findAllByRole('listitem')
    expect(bullets.map((b) => b.textContent ?? '')).toContainEqual(
      expect.stringMatching(/^Values off:/),
    )
  })

  it("exposes the export copy as the 'About export' button's accessible description", () => {
    useProjectData()
    renderWithProviders(<ExportPostmanSection project={project} />)

    expect(screen.getByRole('button', { name: 'About export' })).toHaveAccessibleDescription(/several downloads/)
  })
})
