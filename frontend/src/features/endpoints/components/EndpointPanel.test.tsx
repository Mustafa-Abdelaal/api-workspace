import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { EndpointPanel } from './EndpointPanel'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

function renderPanel() {
  return renderWithProviders(<EndpointPanel projectId={projectId} canEdit />)
}

/** Wait until the endpoint list has loaded by checking for the first endpoint path. */
async function waitForEndpoints() {
  await waitFor(() => {
    const els = screen.getAllByText('/users')
    expect(els.length).toBeGreaterThan(0)
  })
}

describe('EndpointPanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Loading state ──────────────────────────────────────────────────────────

  it('shows skeleton loaders while fetching', () => {
    renderPanel()
    const skeletons = screen.getAllByRole('status')
    expect(skeletons.length).toBeGreaterThan(0)
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('renders the endpoint list after fetching', async () => {
    renderPanel()
    await waitForEndpoints()
    // Both mockEndpoints have path '/users' — two rows should be rendered
    expect(screen.getAllByText('/users')).toHaveLength(2)
  })

  it('shows method badges', async () => {
    renderPanel()
    await waitForEndpoints()
    expect(screen.getByText('GET')).toBeInTheDocument()
    expect(screen.getByText('POST')).toBeInTheDocument()
  })

  it('shows "No endpoints yet." when the list is empty', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderPanel()
    await waitFor(() => expect(screen.getByText('No endpoints yet.')).toBeInTheDocument())
  })

  it('shows an error message when the fetch fails', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderPanel()
    await waitFor(() =>
      expect(screen.getByText('Failed to load endpoints.')).toBeInTheDocument(),
    )
  })

  // ── Tab dispatch ───────────────────────────────────────────────────────────

  it('opens a tab when an endpoint row is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitForEndpoints()

    // Click the GET /users row (the div[role="button"] wrapping the first endpoint)
    const pathEls = screen.getAllByText('/users')
    await user.click(pathEls[0])

    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[0].id)
  })

  it('deduplicates tabs — clicking the same endpoint twice does not add a second tab', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitForEndpoints()

    const pathEls = screen.getAllByText('/users')
    await user.click(pathEls[0])
    await user.click(pathEls[0])

    expect(useUIStore.getState().openTabs).toHaveLength(1)
  })

  // ── Edit modal ─────────────────────────────────────────────────────────────

  it('opens the edit modal pre-filled when an endpoint edit button is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitForEndpoints()

    // Both endpoints share path '/users' — click the first edit button
    const editButtons = screen.getAllByRole('button', { name: `Edit ${mockEndpoints[0].path}` })
    await user.click(editButtons[0])

    expect(screen.getByText('Edit Endpoint')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Endpoint path' })).toHaveValue(mockEndpoints[0].path)
  })

  // ── Create modal ───────────────────────────────────────────────────────────

  it('opens the create modal when the "+" button is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitForEndpoints()

    await user.click(screen.getByRole('button', { name: 'New endpoint' }))
    expect(screen.getByText('New Endpoint')).toBeInTheDocument()
  })

  // ── Delete ─────────────────────────────────────────────────────────────────

  it('closes an open tab when the corresponding endpoint is deleted', async () => {
    const user = userEvent.setup()
    // Pre-open the tab
    useUIStore.setState({
      openTabs: [{ type: 'endpoint' as const, id: mockEndpoints[0].id, endpointId: mockEndpoints[0].id, projectId }],
      activeTabId: mockEndpoints[0].id,
    })

    renderPanel()
    await waitForEndpoints()

    // Both endpoints share path '/users' — use getAllBy and target the first
    const deleteButtons = screen.getAllByRole('button', { name: `Delete ${mockEndpoints[0].path}` })
    await user.click(deleteButtons[0])
    // Renamed from "Confirm delete" to "Delete" when EndpointRow's delete flow moved to
    // the shared AlertDialog pattern (2026-08-20 UX audit P1-5) — stale until now.
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() =>
      expect(
        useUIStore.getState().openTabs.find((t) => t.id === mockEndpoints[0].id),
      ).toBeUndefined(),
    )
  })
})
