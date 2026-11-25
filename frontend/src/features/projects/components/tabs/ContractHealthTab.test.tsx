import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockEndpoints, mockResources } from '@/test/handlers'
import { ContractHealthTab } from './ContractHealthTab'
import type { Project } from '@/types/project'

const API = 'http://localhost:8000/api'
const projectId = mockEndpoints[0].project_id

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: projectId,
    name: 'RX',
    description: null,
    base_url: null,
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: 'owner',
    // The server's role default (ADR 025); pass my_can_edit to model an override.
    my_can_edit: overrides.my_role === undefined || overrides.my_role === 'owner' || overrides.my_role === 'backend',
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    is_verified: false,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

function renderTab() {
  return renderWithProviders(<ContractHealthTab project={makeProject()} />)
}

describe('ContractHealthTab', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Loading state ────────────────────────────────────────────────────────────

  it('shows skeleton loaders while fetching', () => {
    renderTab()
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  })

  // ── Happy path ───────────────────────────────────────────────────────────────

  it('lists every project endpoint with its method and path', async () => {
    renderTab()
    await waitFor(() =>
      expect(screen.getAllByText('/users')).toHaveLength(
        mockEndpoints.filter((e) => e.project_id === projectId).length,
      ),
    )
  })

  it('shows the DTO field count for the endpoint with a linked request schema', async () => {
    renderTab()
    await waitFor(() => expect(screen.getByText('2 fields')).toBeInTheDocument())
  })

  it('shows "None" for the request schema column on an endpoint with no DTO', async () => {
    renderTab()
    await waitFor(() => expect(screen.getAllByText('None').length).toBeGreaterThan(0))
  })

  it('shows "None linked" for the response resource column when no resource is set', async () => {
    renderTab()
    await waitFor(() => expect(screen.getAllByText('None linked').length).toBeGreaterThan(0))
  })

  it('shows the linked resource name and field count when an endpoint links a resource', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], resource_id: mockResources[0].id }] }),
      ),
    )
    renderTab()
    await waitFor(() => expect(screen.getByText(mockResources[0].name)).toBeInTheDocument())
  })

  it("adds the endpoint's extra response fields to the count and names the shape in the tooltip (ADR 030)", async () => {
    const endpoint = { ...mockEndpoints[0], resource_id: mockResources[0].id, response_shape: 'paginated' as const }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpoint] })),
      http.get(`${API}/endpoints/:endpointId/response-fields`, ({ params }) =>
        HttpResponse.json({
          data: ['message', 'status'].map((name) => ({
            id: `extra-${name}`,
            fieldable_id: params.endpointId,
            fieldable_type: 'endpoint',
            name,
            type: 'string',
            required: true,
            nullable: false,
            default_value: null,
            example: null,
            description: null,
            enum_values: null,
            resource_id: null,
            created_at: '2026-01-01T00:00:00.000000Z',
            updated_at: '2026-01-01T00:00:00.000000Z',
          })),
        }),
      ),
    )
    renderTab()

    expect(await screen.findByText(/\+ 2 extra/)).toBeInTheDocument()
    expect(screen.getByTitle(`${mockResources[0].name} — Paginated list under data`)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: `Open ${endpoint.path} — returns ${mockResources[0].name}, Paginated list under data` }),
    ).toBeInTheDocument()
  })

  // ── Interaction ──────────────────────────────────────────────────────────────

  it('opens the endpoint tab when a row is clicked', async () => {
    const user = userEvent.setup()
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))

    const rows = screen.getAllByRole('button', { name: /Open/ })
    await user.click(rows[0])

    const state = useUIStore.getState()
    expect(state.openTabs.some((t) => t.type === 'endpoint' && t.projectId === projectId)).toBe(true)
  })

  // ── Empty state ──────────────────────────────────────────────────────────────

  it('shows "No endpoints yet." when the project has no endpoints', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [] })),
    )
    renderTab()
    await waitFor(() => expect(screen.getByText('No endpoints yet.')).toBeInTheDocument())
  })

  // ── Error state ──────────────────────────────────────────────────────────────

  it('shows an error message when the endpoint list fails to load', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderTab()
    await waitFor(() =>
      expect(screen.getByText('Failed to load contract health.')).toBeInTheDocument(),
    )
  })

  // ── Last Modified column ─────────────────────────────────────────────────────

  it('renders the endpoint\'s updated_at as the Last Modified column value', async () => {
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))
    const expected = new Date(mockEndpoints[0].updated_at).toLocaleString()
    expect(screen.getAllByText(expected).length).toBeGreaterThan(0)
  })

  it('sorts by Last Modified when that column header is clicked', async () => {
    const user = userEvent.setup()
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))

    const header = screen.getByRole('button', { name: /Last Modified/ })
    await user.click(header)

    // Sorting should not error and should preserve every row.
    expect(screen.getAllByText('/users').length).toBeGreaterThan(0)
  })

  // ── Narrow width (UX-settings-contract-health-collapse) ──────────────────────

  it('keeps a floor for the Endpoint column and titles the truncating fixed columns', async () => {
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))

    // Header and rows share one grid whose first track can't shrink below 12rem.
    const header = screen.getByRole('button', { name: /^Endpoint/ }).parentElement
    expect(header?.className).toContain('grid-cols-[minmax(12rem,1fr)')
    const row = screen.getAllByRole('button', { name: /^Open / })[0]
    expect(row.className).toContain('grid-cols-[minmax(12rem,1fr)')

    // Every truncating cell carries its full text as a title (UI-07).
    const modified = new Date(mockEndpoints[0].updated_at).toLocaleString()
    expect(screen.getAllByText(modified)[0].parentElement).toHaveAttribute('title', modified)
    expect(screen.getByRole('button', { name: /Response Resource/ })).toHaveAttribute('title', 'Response Resource')
  })

  // ── Sorting (boundary interaction) ──────────────────────────────────────────

  it('toggles sort direction on the Endpoint column header when clicked twice', async () => {
    const user = userEvent.setup()
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))

    const header = screen.getByRole('button', { name: /Endpoint/ })
    await user.click(header)
    await user.click(header)

    // Sorting twice returns to ascending — the row list should still render without error.
    expect(screen.getAllByText('/users').length).toBeGreaterThan(0)
  })

  // ── "Changed since last viewed" indicator ───────────────────────────────────

  it('shows no "Changed" indicator the first time a project is ever viewed', async () => {
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))
    expect(screen.queryByLabelText('Changed since last viewed')).not.toBeInTheDocument()
  })

  it('shows a "Changed" indicator on a row modified after the last time this project was viewed', async () => {
    useUIStore.setState({
      contractHealthLastViewedAt: { [projectId]: '2025-12-01T00:00:00.000000Z' },
    })
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))
    expect(screen.getAllByLabelText('Changed since last viewed').length).toBeGreaterThan(0)
  })

  it('shows no "Changed" indicator on a row modified before the last time this project was viewed', async () => {
    useUIStore.setState({
      contractHealthLastViewedAt: { [projectId]: '2026-06-01T00:00:00.000000Z' },
    })
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))
    expect(screen.queryByLabelText('Changed since last viewed')).not.toBeInTheDocument()
  })

  it('records the current visit as this project\'s last-viewed time on mount', async () => {
    renderTab()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))
    await waitFor(() =>
      expect(useUIStore.getState().contractHealthLastViewedAt[projectId]).toBeDefined(),
    )
  })
})
