import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { EndpointDetailView } from './EndpointDetailView'
import type { WorkspaceTab } from '@/lib/store'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0] // GET /users — auth_type: 'bearer', description: 'List all users', resource_id: null
const ep2 = mockEndpoints[1] // POST /users — auth_type: 'none', description: null

function tab(endpoint: typeof ep1): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}

describe('EndpointDetailView', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Loading / not-found guard ──────────────────────────────────────────────

  it('shows "Loading endpoint…" before the endpoint list arrives in the cache', () => {
    // The network fetch is async — on the first synchronous render the cache is
    // empty, so the component must fall back to its loading state.
    renderWithProviders(<EndpointDetailView tab={tab(ep1)} />)
    expect(screen.getByText('Loading endpoint…')).toBeInTheDocument()
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('renders the method badge and path after the endpoint list loads', async () => {
    renderWithProviders(<EndpointDetailView tab={tab(ep1)} />)
    await waitFor(() => expect(screen.getByText('GET')).toBeInTheDocument())
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  it('renders the description when it is present', async () => {
    renderWithProviders(<EndpointDetailView tab={tab(ep1)} />)
    await waitFor(() => expect(screen.getByText('List all users')).toBeInTheDocument())
  })

  it('does not render a description block when description is null', async () => {
    // ep2 has description: null — the conditional block must be absent entirely
    renderWithProviders(<EndpointDetailView tab={tab(ep2)} />)
    await waitFor(() => expect(screen.getByText('POST')).toBeInTheDocument())
    expect(screen.queryByText('List all users')).not.toBeInTheDocument()
  })

  // ── auth_type badge ────────────────────────────────────────────────────────

  it('shows the "auth" badge when auth_type is bearer', async () => {
    renderWithProviders(<EndpointDetailView tab={tab(ep1)} />) // auth_type: 'bearer'
    await waitFor(() => expect(screen.getByText('auth')).toBeInTheDocument())
  })

  it('hides the "auth" badge when auth_type is none', async () => {
    renderWithProviders(<EndpointDetailView tab={tab(ep2)} />) // auth_type: 'none'
    await waitFor(() => expect(screen.getByText('POST')).toBeInTheDocument())
    expect(screen.queryByText('auth')).not.toBeInTheDocument()
  })

  // ── resource_id row ────────────────────────────────────────────────────────

  it('hides the Resource ID row when resource_id is null', async () => {
    renderWithProviders(<EndpointDetailView tab={tab(ep1)} />) // resource_id: null
    await waitFor(() => expect(screen.getByText('GET')).toBeInTheDocument())
    expect(screen.queryByText('Resource ID')).not.toBeInTheDocument()
  })

  it('shows the Resource ID row and its value when resource_id is non-null', async () => {
    const endpointWithResource = { ...ep1, resource_id: '01JRRESOURCE0000001' }
    // Override the MSW handler so the fetch itself returns the resource_id — avoids
    // a race where the network response overwrites a manually seeded cache entry.
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [endpointWithResource] }),
      ),
    )
    renderWithProviders(<EndpointDetailView tab={tab(ep1)} />)
    await waitFor(() => expect(screen.getByText('Resource ID')).toBeInTheDocument())
    expect(screen.getByText('01JRRESOURCE0000001')).toBeInTheDocument()
  })

  // ── Reactivity — regression guard for getQueryData → useEndpointList ───────
  //
  // This test would FAIL if EndpointDetailView used queryClient.getQueryData()
  // (a snapshot read), and must PASS with useEndpointList (a live subscription).
  // If this reverts, renames in the endpoint list would not update the detail view.

  it('updates the display reactively when the cache entry changes — live subscription', async () => {
    const rendered = renderWithProviders(<EndpointDetailView tab={tab(ep1)} />)

    // Wait for the initial data to load via the normal MSW-backed fetch
    await waitFor(() => expect(screen.getByText('/users')).toBeInTheDocument())

    // Simulate a rename mutation updating the TanStack Query cache in place
    rendered.queryClient.setQueryData(endpointListQueryKey(projectId), [
      { ...ep1, path: '/users/v2' },
    ])

    // The component must re-render — a snapshot read (getQueryData) would miss this
    await waitFor(() => expect(screen.getByText('/users/v2')).toBeInTheDocument())
    expect(screen.queryByText('/users')).not.toBeInTheDocument()
  })
})
