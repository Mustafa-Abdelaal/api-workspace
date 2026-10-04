import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { sourceEnvironmentsQueryKey } from '@/features/projects/queries/useSourceEnvironments'
import { EndpointEnvironmentBadges } from './EndpointEnvironmentBadges'

const API = 'http://localhost:8000/api'
const PROJECT = '01JRTEST000000PROJ0000001'

function env(id: string, name: string) {
  return { id, project_id: PROJECT, name, is_active: false, created_at: '2026-10-04T00:00:00.000000Z', updated_at: '2026-10-04T00:00:00.000000Z' }
}

function contract(id: string, envId: string | null, name: string) {
  return { id, environment: envId ? { id: envId, name } : null, source: null, summary: null, synced_at: '2026-10-04T10:00:00.000000Z' }
}

/** Contracts most recently synced first: development, production, then the Manual push. */
function useFixture(endpoints: { key: string; contracts: { id: string; compare_hash: string }[] }[]) {
  server.use(
    http.get(`${API}/projects/:projectId/environments`, () =>
      HttpResponse.json({ data: [env('env-dev', 'development'), env('env-prod', 'production')] }),
    ),
    http.get(`${API}/projects/:projectId/source-environments`, () =>
      HttpResponse.json({
        data: {
          contracts: [contract('c-dev', 'env-dev', 'development'), contract('c-prod', 'env-prod', 'production'), contract('c-manual', null, '')],
          endpoints,
        },
      }),
    ),
  )
}

function renderBadges(key: string | null) {
  return renderWithProviders(
    <EndpointEnvironmentBadges endpoint={{ project_id: PROJECT, source: key ? { key, removed_at: null } : null }} />,
  )
}

describe('EndpointEnvironmentBadges', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ activeEnvironmentId: null })
  })

  it('renders nothing for a hand-made endpoint or one only the Manual push has', async () => {
    useFixture([{ key: 'GET /manual', contracts: [{ id: 'c-manual', compare_hash: 'h' }] }])
    const { container, unmount } = renderBadges(null)
    expect(container).toBeEmptyDOMElement()
    unmount()

    const second = renderBadges('GET /manual')
    await waitFor(() => expect(second.queryClient.getQueryData(sourceEnvironmentsQueryKey(PROJECT))).toBeDefined())
    await act(() => new Promise((r) => setTimeout(r, 10)))
    expect(second.container).toBeEmptyDOMElement()
  })

  it('names the environments an endpoint is on, without a differs badge when they agree', async () => {
    useFixture([{ key: 'GET /users', contracts: [{ id: 'c-dev', compare_hash: 'h' }, { id: 'c-prod', compare_hash: 'h' }] }])
    renderBadges('GET /users')

    await userEvent.click(await screen.findByRole('button', { name: 'Environments: development and production' }))
    expect(await screen.findByText('On development and production')).toBeInTheDocument()
    expect(screen.getByText(/each of these environments\s+included this endpoint/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /contract differs/i })).not.toBeInTheDocument()
  })

  it('explains an endpoint the active environment lacks', async () => {
    useFixture([{ key: 'GET /users', contracts: [{ id: 'c-dev', compare_hash: 'h' }] }])
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    renderBadges('GET /users')

    await userEvent.click(await screen.findByRole('button', { name: 'Environments: development' }))
    expect(await screen.findByText(/production’s last push didn’t/)).toBeInTheDocument()
    expect(screen.getByText(/the active environment, production, doesn’t have it/)).toBeInTheDocument()
  })

  it('shows "Contract differs on" relative to the active environment, keyboard-reachable', async () => {
    useFixture([{ key: 'GET /users', contracts: [{ id: 'c-dev', compare_hash: 'a' }, { id: 'c-prod', compare_hash: 'b' }] }])
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    renderBadges('GET /users')

    const differs = await screen.findByRole('button', { name: 'Contract differs on development' })
    differs.focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText(/than production, the active environment/)).toBeInTheDocument()
  })

  it('compares against the most recently synced environment when none is active', async () => {
    useFixture([{ key: 'GET /users', contracts: [{ id: 'c-dev', compare_hash: 'a' }, { id: 'c-prod', compare_hash: 'b' }] }])
    renderBadges('GET /users')

    await userEvent.click(await screen.findByRole('button', { name: 'Contract differs on production' }))
    expect(await screen.findByText(/than development, the most recently synced environment/)).toBeInTheDocument()
  })
})
