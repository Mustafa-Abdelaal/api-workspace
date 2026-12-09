import { beforeEach, describe, expect, it, vi } from 'vitest'
import { playEffect } from '@/lib/sakuga'

vi.mock('@/lib/sakuga', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sakuga')>()),
  playEffect: vi.fn(() => Promise.resolve()),
}))
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { IntegrationReadiness } from './IntegrationReadiness'
import { server } from '@/test/server'
import { mockToken, mockUser } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { renderWithProviders } from '@/test/renderWithProviders'
import type { IntegrationReadiness as Readiness } from '@/types/integrationReadiness'
import type { ProjectIntegration } from '@/types/project'

const API = 'http://localhost:8000/api'
const PROJECT_ID = '01JRTEST00000000PROJECT01'

const pms: ProjectIntegration = {
  id: '01JRTEST000000INTEGRATION1',
  project_id: PROJECT_ID,
  key: 'pms',
  token_last_four: 'wxyz',
  last_synced_at: '2026-11-24T09:30:00.000000Z',
  last_status: 'applied',
  last_summary: null,
  last_source: null,
  last_error: null,
  created_at: '2026-09-28T00:00:00.000000Z',
  updated_at: '2026-09-28T00:00:00.000000Z',
}

const none = { count: 0, endpoints: [] }

const readiness: Readiness = {
  environment: 'production',
  synced_at: '2026-11-24T09:30:00.000000Z',
  no_description: {
    count: 2,
    endpoints: [
      { id: '01JRTEST0000000ENDPOINT001', method: 'GET', path: '/v1/customers' },
      { id: null, method: 'DELETE', path: '/v1/orders/{order}' },
    ],
  },
  no_example: { count: 1, endpoints: [{ id: '01JRTEST0000000ENDPOINT002', method: 'POST', path: '/v1/orders' }] },
  no_response_shape: none,
}

function serve(body: Readiness | null, status = 200) {
  server.use(
    http.get(`${API}/integrations/:integrationId/readiness`, () =>
      status === 200 ? HttpResponse.json({ data: body }) : HttpResponse.json({ message: 'Server Error' }, { status }),
    ),
  )
}

describe('IntegrationReadiness', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: mockToken, user: mockUser })
    useUIStore.setState({ sidebarReadinessFilters: {}, selectedProjectId: null })
    vi.mocked(playEffect).mockClear()
  })

  it('asks for readiness-change when a new push moves the gap total, never on the first report', async () => {
    const changes = () => vi.mocked(playEffect).mock.calls.filter((call) => call[1] === 'readiness-change')
    serve(readiness)
    const view = renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)
    await screen.findByText(/2 no description/)
    expect(changes()).toHaveLength(0)

    serve({ ...readiness, no_description: { ...readiness.no_description, count: 1 } })
    view.rerender(<IntegrationReadiness projectId={PROJECT_ID} integration={{ ...pms, last_synced_at: '2026-11-25T09:30:00.000000Z' }} />)
    await screen.findByText(/1 no description/)
    expect(changes()).toHaveLength(1)
    expect(changes()[0][0]).toBe(screen.getByRole('list', { name: 'What the last production push is missing' }))
    expect(changes()[0][2]).toEqual({ dir: 'up' })

    serve({ ...readiness, no_description: { ...readiness.no_description, count: 5 } })
    view.rerender(<IntegrationReadiness projectId={PROJECT_ID} integration={{ ...pms, last_synced_at: '2026-11-26T09:30:00.000000Z' }} />)
    await screen.findByText(/5 no description/)
    expect(changes()).toHaveLength(2)
    expect(changes()[1][2]).toEqual({ dir: 'down' })
  })

  it('shows one count per gap and hides a gap with nothing missing', async () => {
    serve(readiness)
    renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)

    const list = await screen.findByRole('list', { name: 'What the last production push is missing' })
    expect(list).toHaveTextContent('2 no description')
    expect(list).toHaveTextContent('1 field without example')
    expect(screen.queryByText(/no response shape/)).not.toBeInTheDocument()
  })

  it('opens the chosen endpoint from a count and lists one with no row as plain text', async () => {
    serve(readiness)
    const user = userEvent.setup()
    renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)

    await user.click(await screen.findByRole('button', { name: '2 no description' }))
    expect(await screen.findByText('Endpoints with no description')).toBeInTheDocument()
    expect(screen.getByText('/v1/orders/{order}').closest('button')).toBeNull()

    await user.click(screen.getByRole('button', { name: /\/v1\/customers/ }))
    await waitFor(() =>
      expect(useUIStore.getState().openTabs.some((tab) => tab.id === '01JRTEST0000000ENDPOINT001')).toBe(true),
    )
    expect(useUIStore.getState().selectedProjectId).toBe(PROJECT_ID)
  })

  it("a count's click filters the project's sidebar to its listed endpoints", async () => {
    const user = userEvent.setup()
    serve(readiness)
    renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)

    await user.click(await screen.findByRole('button', { name: '2 no description' }))

    // The endpoint with no row in the app has a null id and is left out of the filter.
    expect(useUIStore.getState().sidebarReadinessFilters[PROJECT_ID]).toEqual({
      label: '2 no description',
      ids: ['01JRTEST0000000ENDPOINT001'],
      capped: false,
    })
    expect(useUIStore.getState().selectedProjectId).toBe(PROJECT_ID)
  })

  it('a gap whose endpoints all lack an app row sets no filter', async () => {
    const user = userEvent.setup()
    serve({
      ...readiness,
      no_description: {
        count: 2,
        endpoints: [
          { id: null, method: 'DELETE', path: '/v1/orders/{order}' },
          { id: null, method: 'PUT', path: '/v1/orders/{order}' },
        ],
      },
    })
    renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)

    await user.click(await screen.findByRole('button', { name: '2 no description' }))

    expect(useUIStore.getState().sidebarReadinessFilters[PROJECT_ID]).toBeUndefined()
  })

  it('a list of 50 endpoints sets capped', async () => {
    const user = userEvent.setup()
    const endpoints = Array.from({ length: 50 }, (_, i) => ({
      id: `01JRTEST0000000ENDPOINT${String(i).padStart(3, '0')}`,
      method: 'GET' as const,
      path: `/v1/items/${i}`,
    }))
    serve({ ...readiness, no_description: { count: 50, endpoints } })
    renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)

    await user.click(await screen.findByRole('button', { name: '50 no description' }))

    const filter = useUIStore.getState().sidebarReadinessFilters[PROJECT_ID]
    expect(filter).toMatchObject({ label: '50 no description', capped: true })
    expect(filter?.ids).toHaveLength(50)
  })

  it('shows nothing when every count is zero', async () => {
    let served = false
    server.use(
      http.get(`${API}/integrations/:integrationId/readiness`, () => {
        served = true
        return HttpResponse.json({
          data: { ...readiness, no_description: none, no_example: none, no_response_shape: none },
        })
      }),
    )
    const { container } = renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)

    await waitFor(() => expect(served).toBe(true))
    expect(container).toBeEmptyDOMElement()
  })

  it('shows nothing before the first push and while loading', async () => {
    let served = false
    server.use(
      http.get(`${API}/integrations/:integrationId/readiness`, () => {
        served = true
        return HttpResponse.json({ data: { ...readiness, synced_at: null, environment: null } })
      }),
    )
    const { container } = renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)

    expect(container).toBeEmptyDOMElement()
    await waitFor(() => expect(served).toBe(true))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('says so when the check fails', async () => {
    serve(null, 500)
    renderWithProviders(<IntegrationReadiness projectId={PROJECT_ID} integration={pms} />)

    const label = await screen.findByText('Gaps unavailable')
    expect(label).toHaveAttribute('title', "Couldn't check what the last push is missing. Reload to try again.")
  })
})
