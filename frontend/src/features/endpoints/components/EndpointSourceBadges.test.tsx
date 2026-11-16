import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { formatExactTime } from '@/lib/formatTime'
import { sourceEnvironmentsQueryKey } from '@/features/projects/queries/useSourceEnvironments'
import type { EndpointSource } from '@/types/endpoint'
import { EndpointSourceBadges } from './EndpointSourceBadges'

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

function renderBadges(source: EndpointSource | null, managed = false) {
  return renderWithProviders(<EndpointSourceBadges endpoint={{ project_id: PROJECT, source }} managed={managed} />)
}

function renderKey(key: string | null, managed = false) {
  return renderBadges(key ? { key, removed_at: null } : null, managed)
}

const REMOVED_AT = '2026-09-30T12:00:00.000000Z'

describe('EndpointSourceBadges', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ activeEnvironmentId: null })
  })

  it('renders nothing for a hand-made endpoint', () => {
    const { container } = renderKey(null)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows "From OpenAPI" in a project nothing syncs to, and explains what an import rewrites when opened', async () => {
    renderKey('GET /users/{}')

    expect(screen.queryByRole('button', { name: /removed from source/i })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'From OpenAPI' }))

    expect(await screen.findByText('Imported from an OpenAPI contract')).toBeInTheDocument()
    expect(screen.getByText('GET /users/{}')).toBeInTheDocument()
    expect(screen.getByText(/By default the next import resets this endpoint to the contract/)).toBeInTheDocument()
  })

  it('shows one "Synced" chip in a project with an integration and says the endpoint is managed by sync', async () => {
    renderKey('GET /users/{}', true)

    expect(screen.queryByRole('button', { name: 'From OpenAPI' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Synced' }))

    expect(await screen.findByText(/Managed by sync: every push writes this endpoint's contract, name, description and/)).toBeInTheDocument()
    expect(screen.queryByText(/By default the next import resets this endpoint/)).not.toBeInTheDocument()
  })

  it('keeps the environments and the difference in the one chip, with no separate chips', async () => {
    useFixture([{ key: 'GET /users', contracts: [{ id: 'c-dev', compare_hash: 'a' }, { id: 'c-prod', compare_hash: 'b' }] }])
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    renderKey('GET /users', true)

    const chip = await screen.findByRole('button', { name: 'Synced' })
    await waitFor(() => expect(chip).toHaveAttribute('title', expect.stringContaining('Contract differs on development')))
    expect(chip).toHaveAttribute('title', expect.stringContaining('On development and production'))
    expect(screen.queryByRole('button', { name: /contract differs|environments:/i })).not.toBeInTheDocument()

    chip.focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('On development and production')).toBeInTheDocument()
    expect(screen.getByText(/each of these environments\s+included this endpoint/)).toBeInTheDocument()
    expect(screen.getByText('Contract differs on development')).toBeInTheDocument()
    expect(screen.getByText(/than production, the active environment/)).toBeInTheDocument()
  })

  it('explains an endpoint the active environment lacks', async () => {
    useFixture([{ key: 'GET /users', contracts: [{ id: 'c-dev', compare_hash: 'h' }] }])
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    renderKey('GET /users')

    await userEvent.click(await screen.findByRole('button', { name: 'Synced' }))
    expect(await screen.findByText(/production’s last push didn’t/)).toBeInTheDocument()
    expect(screen.getByText(/the active environment, production, doesn’t have it/)).toBeInTheDocument()
  })

  it('compares against the most recently synced environment when none is active', async () => {
    useFixture([{ key: 'GET /users', contracts: [{ id: 'c-dev', compare_hash: 'a' }, { id: 'c-prod', compare_hash: 'b' }] }])
    renderKey('GET /users')

    await userEvent.click(await screen.findByRole('button', { name: 'Synced' }))
    expect(await screen.findByText(/than development, the most recently synced environment/)).toBeInTheDocument()
  })

  it('names no environment for an endpoint only the Manual push has', async () => {
    useFixture([{ key: 'GET /manual', contracts: [{ id: 'c-manual', compare_hash: 'h' }] }])
    const view = renderKey('GET /manual')
    await waitFor(() => expect(view.queryClient.getQueryData(sourceEnvironmentsQueryKey(PROJECT))).toBeDefined())
    await act(() => new Promise((r) => setTimeout(r, 10)))

    await userEvent.click(screen.getByRole('button', { name: 'From OpenAPI' }))
    expect(await screen.findByText('Imported from an OpenAPI contract')).toBeInTheDocument()
    expect(screen.queryByText(/^On /)).not.toBeInTheDocument()
  })

  it('adds "Removed from source" for an endpoint the last push no longer included, reachable by keyboard', async () => {
    renderBadges({ key: 'DELETE /users/{}', removed_at: REMOVED_AT })

    expect(screen.getByRole('button', { name: 'From OpenAPI' })).toBeInTheDocument()
    const removed = screen.getByRole('button', { name: /removed from source/i })
    removed.focus()
    await userEvent.keyboard('{Enter}')

    expect(await screen.findByText(/no longer\s+included this endpoint/)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(formatExactTime(REMOVED_AT)))).toBeInTheDocument()
  })

  it('says sync deletes a removed endpoint, instead of offering Delete, in a project with an integration', async () => {
    renderBadges({ key: 'DELETE /users/{}', removed_at: REMOVED_AT }, true)

    await userEvent.click(screen.getByRole('button', { name: /removed from source/i }))

    expect(await screen.findByText(/the next push from the project.s code deletes it once no contract has it/)).toBeInTheDocument()
    expect(screen.queryByText(/Delete it if the route is gone for good/)).not.toBeInTheDocument()
  })
})
