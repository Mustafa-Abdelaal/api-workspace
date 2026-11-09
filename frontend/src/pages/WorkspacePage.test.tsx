import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, act, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useSearchParams } from 'react-router-dom'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, setChosenNoEnvironment } from '@/lib/store'
import { mockUser, mockProjects, mockEndpoints, mockScenarioSuites, mockCreatedProjectId, mockCreatedEndpointId, mockCreatedScenarioSuiteId, mockExamples } from '@/test/handlers'
import type { CreateScenarioSuitePayload, ScenarioSuite } from '@/types/scenario'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { useExecutionStore } from '@/stores/executionStore'
import { WorkspacePage } from './WorkspacePage'

const API = 'http://localhost:8000/api'

// Renders the current router search params as text so tests can assert on the
// live URL mirror effect without a way to reach MemoryRouter's history directly.
function SearchParamsProbe() {
  const [params] = useSearchParams()
  return <div data-testid="url-probe">{params.toString()}</div>
}

// WorkspacePage lazy-loads these three views. Without this, the first test that opens one
// (the Workflow tab tests, a Project Settings tab, the Variables panel) transforms and imports
// the view's whole module graph inside its own findBy/waitFor budget, which a loaded host
// overruns. Imported up front, each lazy boundary resolves from the module cache. The hook gets
// its own 30 s budget (vitest's hook default is 10 s): if it overran, every test in the file would fail.
beforeAll(async () => {
  await Promise.all([
    import('@/features/projects/components/ProjectSettingsView'),
    import('@/features/scenarios/components/ScenarioTabView'),
    import('@/features/variables/components/GlobalVariablesPanel'),
  ])
}, 30_000)

describe('WorkspacePage', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: null,
      openTabs: [],
      activeTabId: null,
      requestDrafts: {},
      isCreatingProject: false,
      recentEndpoints: [],
      favoriteEndpoints: [],
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('renders the top bar with the app title', () => {
    renderWithProviders(<WorkspacePage />)
    expect(screen.getByText('POSTBOY')).toBeInTheDocument()
  })

  it('shows the user email in the top bar', () => {
    renderWithProviders(<WorkspacePage />)
    expect(screen.getByText(mockUser.email)).toBeInTheDocument()
  })

  it('renders the Projects section header in the sidebar', () => {
    renderWithProviders(<WorkspacePage />)
    expect(screen.getByText('Projects')).toBeInTheDocument()
  })

  it('renders the project list after loading', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Alpha API')).toBeInTheDocument())
    expect(screen.getByText('Beta Service')).toBeInTheDocument()
  })

  // ── Deep link (2026-08-22 UX audit follow-up, deep-linkable-endpoint-URLs opportunity) ──

  it('opens the endpoint tab named by ?p=&e= deep-link query params on mount', async () => {
    const projectId = mockEndpoints[0].project_id
    const endpointId = mockEndpoints[0].id
    renderWithProviders(<WorkspacePage />, {
      routerProps: { initialEntries: [`/workspace?p=${projectId}&e=${endpointId}`] },
    })

    await waitFor(() => {
      expect(useUIStore.getState().selectedProjectId).toBe(projectId)
      expect(
        useUIStore.getState().openTabs.some((t) => t.type === 'endpoint' && t.id === endpointId),
      ).toBe(true)
    })
  })

  it('does not open any tab when the deep-link query params are absent', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select a project')).toBeInTheDocument())
    expect(useUIStore.getState().openTabs).toHaveLength(0)
  })

  it('converges to the deep-linked endpoint in the URL after the mount-consume effect opens it (no fight with the continuous mirror)', async () => {
    const projectId = mockEndpoints[0].project_id
    const endpointId = mockEndpoints[0].id
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
      { routerProps: { initialEntries: [`/workspace?p=${projectId}&e=${endpointId}`] } },
    )

    await waitFor(() =>
      expect(screen.getByTestId('url-probe')).toHaveTextContent(`p=${projectId}&e=${endpointId}`),
    )
  })

  // ── Live URL mirror (2026-08-22 UX audit follow-up, deep-linkable-endpoint-URLs
  // continuous-sync slice) — the address bar reflects the active endpoint tab at all
  // times via `replace`, not only right after consuming an explicit deep link. ──

  it('mirrors the active endpoint tab into ?p=/?e= as the active tab changes', async () => {
    const projectId = mockProjects[0].id
    const endpointId = mockEndpoints[0].id
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: endpointId, endpointId, projectId }],
      activeTabId: endpointId,
    })
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
    )

    await waitFor(() =>
      expect(screen.getByTestId('url-probe')).toHaveTextContent(`p=${projectId}&e=${endpointId}`),
    )
  })

  it('mirrors the active project tab into ?p=/?s= as its sub-tab changes', async () => {
    // 2026-08-22 UX audit follow-up — project tabs previously fell through to the "clear
    // the params" branch below like every other non-endpoint tab type, so reloading or
    // sharing a link while e.g. Contract Health was open silently lost that context.
    const projectId = mockProjects[0].id
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'project' as const, id: projectId, endpointId: '', projectId, label: 'Alpha API' }],
      activeTabId: projectId,
    })
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
    )

    await waitFor(() => expect(screen.getByTestId('url-probe')).toHaveTextContent(`p=${projectId}&s=overview`))

    act(() => useUIStore.getState().setProjectSettingsSubTab(projectId, 'contract-health'))

    await waitFor(() =>
      expect(screen.getByTestId('url-probe')).toHaveTextContent(`p=${projectId}&s=contract-health`),
    )
  })

  it('clears ?p=/?e= when the active tab is not an endpoint or project tab', async () => {
    useUIStore.setState({
      selectedProjectId: null,
      openTabs: [{ type: 'scratchpad' as const, id: 'scratchpad', endpointId: '', projectId: '' }],
      activeTabId: 'scratchpad',
    })
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
    )

    await waitFor(() => expect(screen.getByTestId('url-probe').textContent).toBe(''))
  })

  it('clears ?p=/?e= when the last open tab is closed', async () => {
    const projectId = mockProjects[0].id
    const endpointId = mockEndpoints[0].id
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: endpointId, endpointId, projectId }],
      activeTabId: endpointId,
    })
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
    )
    await waitFor(() =>
      expect(screen.getByTestId('url-probe')).toHaveTextContent(`p=${projectId}&e=${endpointId}`),
    )

    act(() => useUIStore.getState().closeTab(endpointId))

    await waitFor(() => expect(screen.getByTestId('url-probe').textContent).toBe(''))
  })

  it('shows the placeholder when no project is selected', async () => {
    renderWithProviders(<WorkspacePage />)
    // Projects exist here (default mock) but none is selected — the "N projects,
    // none selected" state, distinct from the true zero-project hero (2026-08-20
    // UX audit P1-1) — see the "zero-project empty-state CTA" describe below.
    await waitFor(() => expect(screen.getByText('Select a project')).toBeInTheDocument())
  })

  // Recents fill the returning-user empty state instead of a dead hero (2026-08-20 UX audit §21).
  it('lists recently opened endpoints in the no-project-selected state and opens one on click', async () => {
    const recent = {
      endpointId: mockEndpoints[0].id,
      projectId: mockProjects[0].id,
      method: mockEndpoints[0].method,
      name: 'List users',
      path: mockEndpoints[0].path,
    }
    useUIStore.setState({ recentEndpoints: [recent] })

    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select a project')).toBeInTheDocument())

    const recentsList = screen.getByRole('list', { name: 'Recently opened endpoints' })
    expect(within(recentsList).getByText('List users')).toBeInTheDocument()
    expect(within(recentsList).getByText('Alpha API')).toBeInTheDocument()

    await userEvent.setup().click(within(recentsList).getByText('List users'))

    expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[0].id)
    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[0].id)
  })

  it('does not show a Recent section when there are no recently opened endpoints', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select a project')).toBeInTheDocument())
    expect(screen.queryByRole('list', { name: 'Recently opened endpoints' })).not.toBeInTheDocument()
  })

  // Favorites fill the same empty state, listed above Recent (2026-08-20 UX audit §21).
  it('lists favorited endpoints in the no-project-selected state and opens one on click', async () => {
    const favorite = {
      endpointId: mockEndpoints[0].id,
      projectId: mockProjects[0].id,
      method: mockEndpoints[0].method,
      name: 'List users',
      path: mockEndpoints[0].path,
    }
    useUIStore.setState({ favoriteEndpoints: [favorite] })

    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select a project')).toBeInTheDocument())

    const favoritesList = screen.getByRole('list', { name: 'Favorite endpoints' })
    expect(within(favoritesList).getByText('List users')).toBeInTheDocument()
    expect(within(favoritesList).getByText('Alpha API')).toBeInTheDocument()

    await userEvent.setup().click(within(favoritesList).getByText('List users'))

    expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[0].id)
    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[0].id)
  })

  it('does not show a Favorites section when there are no favorited endpoints', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select a project')).toBeInTheDocument())
    expect(screen.queryByRole('list', { name: 'Favorite endpoints' })).not.toBeInTheDocument()
  })

  it('clears auth and navigates on logout', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />, {
      routerProps: { initialEntries: ['/workspace'] },
    })

    await user.click(screen.getByRole('button', { name: 'Log out' }))

    await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
  })

  it('shows "Logging out…" on the button while the logout request is in flight', async () => {
    const user = userEvent.setup()

    // Use a controlled promise so we can verify the pending UI before resolving,
    // and guarantee the request always completes before the test tears down.
    let resolveLogout!: () => void
    server.use(
      http.post(`${API}/auth/logout`, () =>
        new Promise<Response>((resolve) => {
          resolveLogout = () => resolve(new HttpResponse(null, { status: 204 }) as Response)
        }),
      ),
    )

    renderWithProviders(<WorkspacePage />)
    await user.click(screen.getByRole('button', { name: 'Log out' }))

    // Request is still pending — button should reflect the in-flight state
    expect(screen.getByText('Logging out…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Log out' })).toBeDisabled()

    // Resolve the pending request so the test doesn't leave an open fetch
    resolveLogout()
    await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
  })

  it('does not render the user email when the store has a token but no user object', () => {
    useAuthStore.setState({ token: 'valid-token', user: null })
    renderWithProviders(<WorkspacePage />)
    expect(screen.queryByText(mockUser.email)).not.toBeInTheDocument()
  })

  // ── Endpoint panel & placeholder ───────────────────────────────────────────

  it('shows the Endpoints section header when a project is selected', async () => {
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Endpoints')).toBeInTheDocument())
  })

  it('shows the guided zero-endpoint empty state when a project is selected but no tab is open', async () => {
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [],
      activeTabId: null,
    })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() =>
      expect(screen.getByText('Select an endpoint')).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: 'New Endpoint' })).toBeInTheDocument()
  })

  // Scratchpad's only entry point used to be an incidental side effect of the cURL
  // import dialog — no direct, discoverable trigger anywhere in the UI (2026-09-16
  // friction audit). This locks in the empty-state shortcut added as its fix.
  it('clicking the empty-state "Or send a quick request" button opens a Scratchpad tab', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [],
      activeTabId: null,
    })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: /Or send a quick request/i }))

    expect(useUIStore.getState().activeTabId).toBe('scratchpad')
    expect(screen.getByRole('tab', { name: /Scratchpad/i })).toBeInTheDocument()
  })

  it('clicking the empty-state "New Endpoint" button opens the create-endpoint modal', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [],
      activeTabId: null,
    })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'New Endpoint' }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'New Endpoint' })).toBeInTheDocument()
  })

  // UX-workspace-empty-state-cards: the cards are the project's real starting points, and a
  // card is a button only when an existing trigger starts its action.
  it('the empty-state Workflows card brings the sidebar Workflows section into view; Import is plain text', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [],
      activeTabId: null,
    })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())
    const before = useUIStore.getState().scenarioPanelTrigger

    await user.click(screen.getByRole('button', { name: 'Workflows' }))

    expect(useUIStore.getState().scenarioPanelTrigger).toBe(before + 1)
    // (The top bar's own Import menu button is labelled "Import" too, so check the card itself.)
    expect(screen.getByText('Import').closest('button')).toBeNull()
  })

  it('a member who cannot edit sees the New Endpoint card as text, not a button', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({
          data: mockProjects.map((p) => ({ ...p, my_role: 'viewer', my_can_edit: false })),
        }),
      ),
    )
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [],
      activeTabId: null,
    })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())

    expect(screen.getByText('New Endpoint').closest('button')).toBeNull()
    expect(screen.getByRole('button', { name: 'Workflows' })).toBeInTheDocument()
  })

  it('creating an endpoint via the empty-state modal opens it in a new tab and closes the modal', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [],
      activeTabId: null,
    })
    // The static mock GET handler doesn't persist creates — reflect the post-create
    // list here (as other suites in this repo do) so the refetch triggered by the
    // create mutation doesn't overwrite the new tab's endpoint out from under it.
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [
            ...mockEndpoints.filter((e) => e.project_id === mockProjects[0].id),
            { ...mockEndpoints[0], id: mockCreatedEndpointId, path: '/orders' },
          ],
        }),
      ),
    )
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'New Endpoint' }))
    await user.type(screen.getByLabelText('Endpoint path'), '/orders')
    await user.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(mockCreatedEndpointId))
  })

  // Regression: the sidebar's Projects/Endpoints tree wrapper must not consume the
  // entire sidebar height and push the Resources section out of reach (Phase 5.12 Track 2).
  it('renders the Resources section and its "New resource" control alongside Endpoints, not pushed out of the DOM', async () => {
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Endpoints')).toBeInTheDocument())
    expect(screen.getByText('Resources')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New resource' })).toBeInTheDocument()
  })

  it('shows "Select a project" when no project is selected', async () => {
    useUIStore.setState({ selectedProjectId: null })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select a project')).toBeInTheDocument())
  })

  it('shows "Select a project" when selectedProjectId refers to a project no longer in the list (stale/closed tabs regression)', async () => {
    useUIStore.setState({
      selectedProjectId: 'stale-project-id-not-in-list',
      openTabs: [],
      activeTabId: null,
    })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Alpha API')).toBeInTheDocument())
    expect(screen.getByText('Select a project')).toBeInTheDocument()
    expect(screen.queryByText('Select an endpoint')).not.toBeInTheDocument()
  })

  it('renders the TabBar when a tab is open', async () => {
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [{ type: 'endpoint' as const, id: mockEndpoints[0].id, endpointId: mockEndpoints[0].id, projectId: mockProjects[0].id }],
      activeTabId: mockEndpoints[0].id,
    })
    renderWithProviders(<WorkspacePage />)
    // TabBar renders a tablist labelled "Open endpoints" when tabs are open
    await waitFor(() =>
      expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument(),
    )
  })

  it('shows an imported endpoint\'s source badges in the view strip, outside its tablist, in Run and Contract', async () => {
    const imported = { ...mockEndpoints[0], source: { key: 'GET /users', removed_at: '2026-09-30T12:00:00.000000Z' } }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: mockEndpoints.filter((e) => e.project_id === imported.project_id).map((e) => (e.id === imported.id ? imported : e)) }),
      ),
    )
    useUIStore.setState({
      selectedProjectId: imported.project_id,
      openTabs: [{ type: 'endpoint' as const, id: imported.id, endpointId: imported.id, projectId: imported.project_id }],
      activeTabId: imported.id,
    })
    renderWithProviders(<WorkspacePage />)

    const fromOpenApi = await screen.findByRole('button', { name: /from openapi/i })
    expect(screen.getByRole('button', { name: /removed from source/i })).toBeInTheDocument()
    const viewModes = screen.getByRole('tablist', { name: 'Endpoint view mode' })
    expect(viewModes).not.toContainElement(fromOpenApi)

    await userEvent.click(within(viewModes).getByRole('tab', { name: /contract/i }))
    expect(screen.getByRole('button', { name: /from openapi/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /removed from source/i })).toBeInTheDocument()
  })

  it('says an imported endpoint is managed by sync when its project has an integration (ADR 038)', async () => {
    const imported = { ...mockEndpoints[0], source: { key: 'GET /users', removed_at: null } }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: mockEndpoints.filter((e) => e.project_id === imported.project_id).map((e) => (e.id === imported.id ? imported : e)) }),
      ),
      http.get(`${API}/projects/:projectId/integrations`, ({ params }) =>
        HttpResponse.json({
          data: [{
            id: '01JRTEST000000INTEGRATION1',
            project_id: params.projectId as string,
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
    useUIStore.setState({
      selectedProjectId: imported.project_id,
      openTabs: [{ type: 'endpoint' as const, id: imported.id, endpointId: imported.id, projectId: imported.project_id }],
      activeTabId: imported.id,
    })
    renderWithProviders(<WorkspacePage />)

    // The open popover follows the integrations list, whenever it arrives.
    await userEvent.click(await screen.findByRole('button', { name: /from openapi/i }))
    expect(await screen.findByText(/Managed by sync: every push writes this endpoint/)).toBeInTheDocument()
    expect(screen.queryByText(/By default the next import resets this endpoint/)).not.toBeInTheDocument()
  })
})

// ── First-run clarity: auto-open the only project ───────────────────────────

describe('WorkspacePage — single-project auto-select', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: null,
      openTabs: [],
      activeTabId: null,
      requestDrafts: {},
      isCreatingProject: false,
      recentEndpoints: [],
      favoriteEndpoints: [],
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('auto-selects the only project when exactly one exists and none is selected', async () => {
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProjects[0]] })),
    )
    renderWithProviders(<WorkspacePage />)

    await waitFor(() => expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[0].id))
    expect(screen.queryByText('Create a project to get started')).not.toBeInTheDocument()
  })

  it('does not override an existing selection', async () => {
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProjects[0]] })),
    )
    useUIStore.setState({ selectedProjectId: mockProjects[1].id })
    renderWithProviders(<WorkspacePage />)

    await waitFor(() => expect(screen.getByText('Alpha API')).toBeInTheDocument())
    expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[1].id)
  })

  it('does not auto-select when more than one project exists', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Beta Service')).toBeInTheDocument())
    expect(useUIStore.getState().selectedProjectId).toBeNull()
    expect(screen.getByText('Select a project')).toBeInTheDocument()
  })
})

// ── Contract View Mode ─────────────────────────────────────────────────────────

describe('WorkspacePage — Contract view mode', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [{ type: 'endpoint' as const, id: mockEndpoints[0].id, endpointId: mockEndpoints[0].id, projectId: mockProjects[0].id }],
      activeTabId: mockEndpoints[0].id,
      requestDrafts: {},
      isCreatingProject: false,
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('shows "Run" and "Contract" tabs in the view mode toggle when an endpoint tab is active', () => {
    renderWithProviders(<WorkspacePage />)
    const viewModeBar = screen.getByRole('tablist', { name: 'Endpoint view mode' })
    expect(viewModeBar).toBeInTheDocument()
    // Both mode tabs present
    expect(screen.getByRole('tab', { name: 'Run' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Contract' })).toBeInTheDocument()
  })

  it('"Run" tab is selected by default', () => {
    renderWithProviders(<WorkspacePage />)
    expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Contract' })).toHaveAttribute('aria-selected', 'false')
  })

  it('clicking "Contract" tab switches to ContractView', async () => {
    const user = userEvent.setup()
    // Ensure endpoint 0 returns 404 for DTO (no schema defined)
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, () =>
        HttpResponse.json({ message: 'Not Found.' }, { status: 404 }),
      ),
    )
    renderWithProviders(<WorkspacePage />)

    await user.click(screen.getByRole('tab', { name: 'Contract' }))

    expect(screen.getByRole('tab', { name: 'Contract' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'false')

    // Contract tab's guided empty state is visible
    await waitFor(() =>
      expect(screen.getByText(/generate the contract instead of typing it by hand/i)).toBeInTheDocument(),
    )
  })

  it('Search everywhere "Send request" from Contract switches back to Run, where the request panel answers it once', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, () =>
        HttpResponse.json({ message: 'Not Found.' }, { status: 404 }),
      ),
    )
    renderWithProviders(<WorkspacePage />)
    await user.click(screen.getByRole('tab', { name: 'Contract' }))
    expect(screen.getByRole('tab', { name: 'Contract' })).toHaveAttribute('aria-selected', 'true')

    act(() => useUIStore.getState().triggerSendActiveRequest(mockEndpoints[0].id))

    await waitFor(() => expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'true'))
    const trigger = useUIStore.getState().sendActiveRequestTrigger
    await waitFor(() => expect(useUIStore.getState().handledSendActiveRequestTrigger).toBe(trigger))
  })

  it('view mode resets to "Run" when the active endpoint tab changes', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [
        { type: 'endpoint' as const, id: mockEndpoints[0].id, endpointId: mockEndpoints[0].id, projectId: mockProjects[0].id },
        { type: 'endpoint' as const, id: mockEndpoints[1].id, endpointId: mockEndpoints[1].id, projectId: mockProjects[0].id },
      ],
      activeTabId: mockEndpoints[0].id,
      requestDrafts: {},
      isCreatingProject: false,
    })

    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, () =>
        HttpResponse.json({ message: 'Not Found.' }, { status: 404 }),
      ),
    )
    renderWithProviders(<WorkspacePage />)

    // Switch to Contract
    await user.click(screen.getByRole('tab', { name: 'Contract' }))
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Contract' })).toHaveAttribute('aria-selected', 'true'),
    )

    // Change the active tab via the store (simulates clicking a tab)
    act(() => {
      useUIStore.getState().setActiveTab(mockEndpoints[1].id)
    })

    // The useEffect in WorkspacePage resets viewMode to 'run'
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'true'),
    )
    expect(screen.getByRole('tab', { name: 'Contract' })).toHaveAttribute('aria-selected', 'false')
  })
})

// ── Run view header — description + save status/action ─────────────────────
//
// The save status/action sits in the Run/Contract/Examples/History tab row (2026-09-14 layout
// pass); the endpoint's description is the summary card's Description line below it
// (UX-sync-endpoint-descriptions), no longer in the tab row.

describe('WorkspacePage — Run view header (save status, description line)', () => {
  const projectId = mockProjects[0].id
  const ep1 = mockEndpoints[0] // GET /users — description: 'List all users'
  const ep2 = mockEndpoints[1] // POST /users — description: null

  beforeEach(() => {
    // saveStatus is module-scoped Zustand state that otherwise leaks across tests in
    // this file (CLAUDE.md §9's "useUIStore is module-scoped" tooling quirk) — this
    // describe block is the one place in this file that reads it, so it's the one
    // place that needs the explicit reset.
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: ep1.id, endpointId: ep1.id, projectId }],
      activeTabId: ep1.id,
      requestDrafts: {},
      isCreatingProject: false,
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  async function waitForEndpointLoaded() {
    await screen.findByRole('combobox', { name: 'HTTP method' })
  }

  it('shows the description in the summary card\'s Description line, not in the view-mode tab row', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    const description = screen.getByText('List all users')
    expect(screen.getByText('Description')).toBeInTheDocument()
    expect(description.closest('[role="tablist"]')).toBeNull()
    expect(screen.getByRole('tablist', { name: 'Endpoint view mode' }).parentElement).not.toContainElement(description)
  })

  it('the Base URL chip\'s "Set a Base URL in Project Settings" link lands on Overview with the Base URL field focused (2026-10-11 UX audit)', async () => {
    // The project's settings were last left on Members — the link must still land on Overview.
    useUIStore.setState({ activeProjectSettingsSubTab: { [projectId]: 'members' } })
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('button', { name: 'No base URL set' }))
    await user.click(await screen.findByRole('button', { name: 'Edit Base URL' }))

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Base URL' })).toHaveFocus())
    expect(useUIStore.getState().activeTabId).toBe(projectId)
    expect(useUIStore.getState().activeProjectSettingsSubTab[projectId]).toBe('overview')
    expect(useUIStore.getState().pendingBaseUrlFocusProjectId).toBeNull()
  })

  it('renders no Description line when description is null', async () => {
    useUIStore.setState({
      openTabs: [{ type: 'endpoint' as const, id: ep2.id, endpointId: ep2.id, projectId }],
      activeTabId: ep2.id,
    })
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    expect(screen.queryByText('List all users')).not.toBeInTheDocument()
    expect(screen.queryByText('Description')).not.toBeInTheDocument()
  })

  it('updates the Description line when the endpoint data changes in the cache', async () => {
    const rendered = renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    expect(screen.getByText('List all users')).toBeInTheDocument()

    rendered.queryClient.setQueryData(endpointListQueryKey(projectId), [
      { ...ep1, description: 'Updated description' },
    ])

    await waitFor(() => expect(screen.getByText('Updated description')).toBeInTheDocument())
  })

  it('shows the SaveStatusIndicator once a method edit is made, with a Save action', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()

    expect(screen.queryByLabelText('Unsaved changes')).not.toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const postOption = await screen.findByRole('option', { name: 'POST' })
    await user.click(postOption)

    expect(await screen.findByLabelText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('offers no Save to a member who cannot edit the project: the status reads view only', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: mockProjects.map((p) => ({ ...p, my_role: 'viewer', my_can_edit: false })) }),
      ),
    )
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.click(await screen.findByRole('option', { name: 'POST' }))

    expect(await screen.findByText(/View only — changes aren.t saved/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Unsaved changes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })

  it('shows a Save button once there are unsaved changes, and persists on click', async () => {
    // A real backend's list endpoint reflects a PATCH immediately — the async
    // invalidate-then-refetch useUpdateEndpoint fires alongside its synchronous
    // cache patch would otherwise land back on this static fixture and revert the
    // method, re-tripping the draft-vs-saved diff (lib/endpointDraftDiff.ts).
    let currentEndpoint = ep1
    server.use(
      http.patch(`${API}/endpoints/:id`, () => {
        currentEndpoint = { ...ep1, method: 'POST' }
        return HttpResponse.json({ data: currentEndpoint })
      }),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [currentEndpoint] })),
    )
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()

    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.click(await screen.findByRole('option', { name: 'POST' }))

    const saveButton = await screen.findByRole('button', { name: 'Save' })
    await user.click(saveButton)

    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved'))
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })
})

// ── Zero-project empty-state CTA (Phase 5.10 Track E) ──────────────────────

describe('WorkspacePage — zero-project empty-state CTA', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: null,
      openTabs: [],
      activeTabId: null,
      requestDrafts: {},
      isCreatingProject: false,
      recentEndpoints: [],
      favoriteEndpoints: [],
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    // This describe block is about the true zero-project state — previously it
    // relied on the default (non-empty) mock project list, so it was accidentally
    // asserting the exact bug the 2026-08-20 UX audit (P1-1) flagged: the "Create
    // your first project" hero rendering even when projects already exist.
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [] })),
    )
  })

  it('shows a primary "Create your first project" button in the zero-project empty state', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create your first project' })).toBeInTheDocument())
  })

  it('asks a new user to create a project and names Workflows, without DTO jargon (2026-10-11 UX audit)', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Create a project to get started')).toBeInTheDocument())
    expect(screen.queryByText(/select a project/i)).not.toBeInTheDocument()
    expect(screen.getByText('Workflows')).toBeInTheDocument()
    expect(screen.queryByText(/DTO/)).not.toBeInTheDocument()
  })

  it('also offers "Or send a quick request" in the true zero-project empty state', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => screen.getByRole('button', { name: /Or send a quick request/i }))

    await user.click(screen.getByRole('button', { name: /Or send a quick request/i }))

    expect(useUIStore.getState().activeTabId).toBe('scratchpad')
  })

  it('clicking the empty-state "Create your first project" button opens a create-project modal (Phase 5.12 Track 1)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => screen.getByRole('button', { name: 'Create your first project' }))

    await user.click(screen.getByRole('button', { name: 'Create your first project' }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Project name')).toBeInTheDocument()
    // Distinct from the sidebar's dense inline "+" affordance — untouched by this fix.
    expect(useUIStore.getState().isCreatingProject).toBe(false)
  })

  it('creating a project via the empty-state modal selects it and closes the modal', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => screen.getByRole('button', { name: 'Create your first project' }))

    await user.click(screen.getByRole('button', { name: 'Create your first project' }))
    await user.type(screen.getByLabelText('Project name'), 'Storefront API')
    await user.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() =>
      expect(useUIStore.getState().selectedProjectId).toBe(mockCreatedProjectId),
    )
  })
})

// ── Keyboard shortcuts (Phase 5.10 Track H) ─────────────────────────────────

describe('WorkspacePage — Track H keyboard shortcuts', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [
        { type: 'endpoint' as const, id: mockEndpoints[0].id, endpointId: mockEndpoints[0].id, projectId: mockProjects[0].id },
        { type: 'endpoint' as const, id: mockEndpoints[1].id, endpointId: mockEndpoints[1].id, projectId: mockProjects[0].id },
      ],
      activeTabId: mockEndpoints[0].id,
      requestDrafts: {},
      isCreatingProject: false,
      commandPaletteTrigger: 0,
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('Ctrl+2 switches the active tab to the second open tab', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    fireEvent.keyDown(document, { key: '2', ctrlKey: true })

    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[1].id)
  })

  it('Ctrl+9 is a no-op when fewer than nine tabs are open', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    fireEvent.keyDown(document, { key: '9', ctrlKey: true })

    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[0].id)
  })

  // Browsers keep Ctrl+W / Ctrl+Shift+T / Ctrl+Shift+N, so these actions have one Alt chord
  // each, the same on the web and in the desktop app. `code` is matched because
  // Option+letter types another character on macOS.
  it('the browser-reserved Ctrl chords do nothing, on the web and in the desktop app alike', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const tabsBefore = useUIStore.getState().openTabs.length
    const themeBefore = useUIStore.getState().theme

    fireEvent.keyDown(document, { key: 'w', ctrlKey: true })
    fireEvent.keyDown(document, { key: 'w', metaKey: true })
    fireEvent.keyDown(document, { key: 'T', ctrlKey: true, shiftKey: true })
    fireEvent.keyDown(document, { key: 'N', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().openTabs.length).toBe(tabsBefore)
    expect(useUIStore.getState().theme).toBe(themeBefore)
    expect(useUIStore.getState().isCreatingProject).toBe(false)
  })

  it('Alt+Shift+N opens the new-project form', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    fireEvent.keyDown(document, { key: 'Ń', code: 'KeyN', altKey: true, shiftKey: true })

    expect(useUIStore.getState().isCreatingProject).toBe(true)
  })

  it('Alt+Shift+D toggles the theme', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const before = useUIStore.getState().theme

    fireEvent.keyDown(document, { key: 'Î', code: 'KeyD', altKey: true, shiftKey: true })

    expect(useUIStore.getState().theme).not.toBe(before)
  })

  it('Alt+W closes the active tab when more than one is open', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const before = useUIStore.getState().openTabs.length
    expect(before).toBeGreaterThan(1)

    fireEvent.keyDown(document, { key: '∑', code: 'KeyW', altKey: true })

    await waitFor(() => expect(useUIStore.getState().openTabs.length).toBe(before - 1))
  })

  it('Alt+W closes the last open tab too, like its × button', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const [only] = useUIStore.getState().openTabs
    act(() => useUIStore.setState({ openTabs: [only], activeTabId: only.id }))

    fireEvent.keyDown(document, { key: '∑', code: 'KeyW', altKey: true })

    await waitFor(() => expect(useUIStore.getState().openTabs).toHaveLength(0))
    expect(useUIStore.getState().activeTabId).toBeNull()
  })

  it('AltGr characters (Ctrl+Alt) do not trigger the Alt chords', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    const before = useUIStore.getState().theme

    fireEvent.keyDown(document, { key: 'Ð', code: 'KeyD', altKey: true, ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().theme).toBe(before)
  })

  it('Ctrl+Shift+S bumps the scenario panel scroll trigger (Finding 14)', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    fireEvent.keyDown(document, { key: 'S', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().scenarioPanelTrigger).toBe(1)
  })

  it('Ctrl+Shift+R bumps the run-active-suite trigger (Finding 14)', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    fireEvent.keyDown(document, { key: 'R', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().runActiveScenarioSuiteTrigger).toBe(1)
  })

  it('Ctrl+Shift+V toggles the Variables panel outside a text field', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const before = useUIStore.getState().globalVariablesPanelOpen

    fireEvent.keyDown(document, { key: 'V', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(!before)
  })

  it('Ctrl+Shift+V inside a text field is left to the browser to paste, not a panel toggle', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const before = useUIStore.getState().globalVariablesPanelOpen
    const field = document.createElement('input')
    document.body.appendChild(field)

    try {
      const event = new KeyboardEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })
      field.dispatchEvent(event)

      expect(event.defaultPrevented).toBe(false)
      expect(useUIStore.getState().globalVariablesPanelOpen).toBe(before)
    } finally {
      field.remove()
    }
  })

  it('Ctrl+Shift+K bumps the command palette trigger, not the plain sidebar-search one', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    fireEvent.keyDown(document, { key: 'K', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().commandPaletteTrigger).toBe(1)
    expect(useUIStore.getState().sidebarSearchTrigger).toBe(0)
  })

  it('pressing Shift twice opens Search everywhere (SEARCH-01)', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const before = useUIStore.getState().commandPaletteTrigger

    for (let i = 0; i < 2; i++) {
      fireEvent.keyDown(document, { key: 'Shift', shiftKey: true })
      fireEvent.keyUp(document, { key: 'Shift' })
    }

    expect(useUIStore.getState().commandPaletteTrigger).toBe(before + 1)
  })
})

// ── Keyboard shortcuts (Phase 5.11 Finding 4.2) ─────────────────────────────

describe('WorkspacePage — Phase 5.11 keyboard shortcuts', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [
        { type: 'endpoint' as const, id: mockEndpoints[0].id, endpointId: mockEndpoints[0].id, projectId: mockProjects[0].id },
      ],
      activeTabId: mockEndpoints[0].id,
      requestDrafts: {
        [mockEndpoints[0].id]: { method: 'POST', url: '/x', headers: [], body: '{"a":1}' },
      },
      isCreatingProject: false,
      activeEnvironmentId: null,
      commandPaletteTrigger: 0,
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('Ctrl+L focuses the URL bar', async () => {
    renderWithProviders(<WorkspacePage />)
    const urlInput = await screen.findByRole('combobox', { name: 'Request URL' })
    expect(urlInput).not.toHaveFocus()

    fireEvent.keyDown(document, { key: 'l', ctrlKey: true })

    expect(urlInput).toHaveFocus()
  })

  it('Ctrl+Shift+F pretty-prints the active tab\'s JSON body', async () => {
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'Request URL' })

    fireEvent.keyDown(document, { key: 'F', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().requestDrafts[mockEndpoints[0].id].body).toBe(
      JSON.stringify({ a: 1 }, null, 2),
    )
  })

  it('Ctrl+Shift+E cycles to the next environment and wraps around', async () => {
    // Start from a deliberate "No Environment": a member with no choice at all would
    // be started on the first non-production environment (UX-env-unselected-first-run).
    setChosenNoEnvironment(mockProjects[0].id, true)
    server.use(
      http.get(`${API}/projects/${mockProjects[0].id}/environments`, () =>
        HttpResponse.json({
          data: [
            { id: 'env-1', project_id: mockProjects[0].id, name: 'Local', is_active: false, created_at: '', updated_at: '' },
            { id: 'env-2', project_id: mockProjects[0].id, name: 'Staging', is_active: false, created_at: '', updated_at: '' },
          ],
        }),
      ),
      http.post(`${API}/environments/:envId/activate`, ({ params }) =>
        HttpResponse.json({
          data: { id: params.envId, project_id: mockProjects[0].id, name: 'x', is_active: true, created_at: '', updated_at: '' },
        }),
      ),
    )
    const { queryClient } = renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'Request URL' })
    // Wait for the environments query to settle before pressing the cycle shortcut —
    // otherwise the keydown handler's closure would still see an empty list and no-op.
    await waitFor(() =>
      expect(queryClient.getQueryData(['environments', mockProjects[0].id])).toBeDefined(),
    )

    fireEvent.keyDown(document, { key: 'E', ctrlKey: true, shiftKey: true })
    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-1'))

    fireEvent.keyDown(document, { key: 'E', ctrlKey: true, shiftKey: true })
    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-2'))

    fireEvent.keyDown(document, { key: 'E', ctrlKey: true, shiftKey: true })
    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-1'))
    setChosenNoEnvironment(mockProjects[0].id, false)
  })

  it('Ctrl+Shift+E keeps the new environment when the activate call never reaches the server', async () => {
    let activateCalled = false
    setChosenNoEnvironment(mockProjects[0].id, true)
    server.use(
      http.get(`${API}/projects/${mockProjects[0].id}/environments`, () =>
        HttpResponse.json({
          data: [{ id: 'env-1', project_id: mockProjects[0].id, name: 'Local', is_active: false, created_at: '', updated_at: '' }],
        }),
      ),
      http.post(`${API}/environments/:envId/activate`, () => {
        activateCalled = true
        return HttpResponse.error()
      }),
    )
    const { queryClient } = renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'Request URL' })
    await waitFor(() =>
      expect(queryClient.getQueryData(['environments', mockProjects[0].id])).toBeDefined(),
    )

    fireEvent.keyDown(document, { key: 'E', ctrlKey: true, shiftKey: true })
    await waitFor(() => expect(activateCalled).toBe(true))
    await waitFor(() => expect(queryClient.isMutating()).toBe(0))
    expect(useUIStore.getState().activeEnvironmentId).toBe('env-1')
    setChosenNoEnvironment(mockProjects[0].id, false)
  })

  it('Ctrl+Shift+E is a no-op when the project has no environments', async () => {
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'Request URL' })

    fireEvent.keyDown(document, { key: 'E', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().activeEnvironmentId).toBeNull()
  })
})

// Workflow-as-a-Tab (2026-08-20 UX audit §21 / P2-7)
describe('WorkspacePage — Workflow (scenario) tab routing', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('renders ScenarioTabView (Edit/Run toggle) for an active scenario-type tab', async () => {
    const suite = mockScenarioSuites[0]
    useUIStore.setState({
      selectedProjectId: suite.project_id,
      openTabs: [{ type: 'scenario', id: suite.id, endpointId: '', projectId: suite.project_id }],
      activeTabId: suite.id,
      commandPaletteTrigger: 0,
    })
    renderWithProviders(<WorkspacePage />)

    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Workflow view mode' })).toBeInTheDocument())
    expect(screen.getByRole('tab', { name: /edit/i })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /run/i })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByDisplayValue(suite.name)).toBeInTheDocument())
  })

  it('after creating a Workflow, its swapped-in tab Edit view shows the saved name and steps, not an empty form', async () => {
    resetUIStore()
    const projectId = mockScenarioSuites[0].project_id
    let createdSuite: ScenarioSuite | null = null
    // Real server behavior: the list includes the new suite once POST has succeeded.
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        const body = (await request.json()) as CreateScenarioSuitePayload
        createdSuite = {
          ...mockScenarioSuites[0],
          id: mockCreatedScenarioSuiteId,
          name: body.name,
          steps: (body.steps ?? []).map((step, index) => ({
            ...mockScenarioSuites[0].steps[0],
            id: `01JRTEST000000STEP999999${index}`,
            scenario_suite_id: mockCreatedScenarioSuiteId,
            label: step.label,
            method: step.method,
            url: step.url,
            body: null,
          })),
        }
        return HttpResponse.json({ data: createdSuite }, { status: 201 })
      }),
      http.get(`${API}/projects/:projectId/scenario-suites`, () =>
        HttpResponse.json({ data: createdSuite ? [...mockScenarioSuites, createdSuite] : mockScenarioSuites }),
      ),
    )
    const tempTabId = 'temp-new-workflow-tab'
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'scenario', id: tempTabId, endpointId: '', projectId }],
      activeTabId: tempTabId,
      activeScenarioTabViewMode: { [tempTabId]: 'edit' },
      commandPaletteTrigger: 0,
    })
    renderWithProviders(<WorkspacePage />)

    const nameInput = await screen.findByLabelText('Workflow name')
    fireEvent.change(nameInput, { target: { value: 'Checkout Flow' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Place Order' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(mockCreatedScenarioSuiteId))
    await waitFor(() => expect(screen.getByText('Edit Workflow')).toBeInTheDocument())
    expect(screen.getByDisplayValue('Checkout Flow')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Place Order')).toBeInTheDocument()
    expect(useUIStore.getState().scenarioDrafts[mockCreatedScenarioSuiteId]?.form.name).toBe('Checkout Flow')
  })
})

// ── Example tabs ─────────────────────────────────────────────────────────────

describe('WorkspacePage — Example tabs', () => {
  const projectId = mockProjects[0].id
  const ep1 = mockEndpoints[0]
  const example = mockExamples[0]
  const exampleTab = { type: 'example' as const, id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }

  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: ep1.id, endpointId: ep1.id, projectId }, exampleTab],
      activeTabId: exampleTab.id,
      isCreatingProject: false,
    })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
  })

  it('renders the example header and request panel instead of the Run/Contract/Examples/History row', async () => {
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    expect(await screen.findByText('Edits here aren’t saved to the endpoint')).toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Endpoint view mode' })).not.toBeInTheDocument()
  })

  it('closes an Example tab whose example no longer exists', async () => {
    server.use(http.get('http://localhost:8000/api/endpoints/:endpointId/examples', () => HttpResponse.json({ data: [] })))
    renderWithProviders(<WorkspacePage />)

    await waitFor(() => expect(useUIStore.getState().openTabs.some((t) => t.id === exampleTab.id)).toBe(false))
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([ep1.id])
  })
})

// ── History → Load into Run ─────────────────────────────────────────────────

describe('WorkspacePage — Load into Run from History', () => {
  const projectId = mockProjects[0].id
  const ep1 = mockEndpoints[0] // GET /users — auth_type: 'bearer'

  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: ep1.id, endpointId: ep1.id, projectId }],
      activeTabId: ep1.id,
      isCreatingProject: false,
    })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    server.use(
      http.get('http://localhost:8000/api/endpoints/:endpointId/history', () =>
        HttpResponse.json({
          data: [{
            id: '01HISTORY0000000000000001',
            endpoint_id: ep1.id,
            kind: 'request',
            method: 'GET',
            url: 'https://api.example.com/v1/users?page=2',
            request_headers: { Authorization: '[redacted]', 'X-Trace': 'abc' },
            request_body: null,
            response_status_code: 200,
            response_headers: {},
            response_body: '{}',
            duration_ms: 12,
            created_at: '2026-09-25T10:00:00Z',
          }],
        }),
      ),
    )
  })

  it("restores the entry onto the endpoint's own path, without the base URL or the redacted auth header", async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText('https://api.example.com/v1/users?page=2'))
    await user.click(screen.getByRole('button', { name: /Load into Run/ }))

    const draft = useUIStore.getState().requestDrafts[ep1.id]
    expect(draft.url).toBe('/users?page=2')
    expect(draft.headers.map((h) => [h.key, h.value])).toEqual([['X-Trace', 'abc']])
    expect(useUIStore.getState().queryParamDrafts[ep1.id]).toEqual([{ key: 'page', value: '2', enabled: true }])
    expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Parameter page: added with the value 2')).toBeInTheDocument()
    expect(screen.getByText('Header X-Trace: added with the value abc')).toBeInTheDocument()
    expect(screen.getByText("The Authorization header is hidden in History, so the endpoint's own auth is still used.")).toBeInTheDocument()
  })

  function historyEntry(url: string, headers: Record<string, string>) {
    return {
      id: '01HISTORY0000000000000002',
      endpoint_id: ep1.id,
      kind: 'request',
      method: 'GET',
      url,
      request_headers: headers,
      request_body: null,
      response_status_code: 200,
      response_headers: {},
      response_body: '{}',
      duration_ms: 12,
      created_at: '2026-09-25T10:00:00Z',
    }
  }

  async function loadEntry(user: ReturnType<typeof userEvent.setup>, url: string) {
    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText(url))
    await user.click(screen.getByRole('button', { name: /Load into Run/ }))
  }

  it("leaves out a project default header and the auth draft's API-key header", async () => {
    const user = userEvent.setup()
    const url = 'https://api.example.com/v1/users'
    server.use(
      http.get('http://localhost:8000/api/endpoints/:endpointId/history', () =>
        HttpResponse.json({ data: [historyEntry(url, { 'X-Team': 'core', 'X-Key': 's3cret', 'X-Trace': 'abc' })] })),
      http.get('http://localhost:8000/api/projects/:projectId/default-headers', () =>
        HttpResponse.json({ data: [{ id: '01DH', project_id: projectId, key: 'X-Team', value: 'core', order: 0, created_at: '', updated_at: '' }] })),
    )
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    useUIStore.getState().setAuthDraft(ep1.id, 'api_key', { type: 'api_key', keyHeader: 'X-Key', keyVariable: '{{key}}' })

    await loadEntry(user, url)

    expect(useUIStore.getState().requestDrafts[ep1.id].headers.map((h) => h.key)).toEqual(['X-Trace'])
  })

  it('shows the different-path warning in the note instead of a toast', async () => {
    const user = userEvent.setup()
    const url = 'https://api.example.com/v1/accounts/7'
    server.use(
      http.get('http://localhost:8000/api/endpoints/:endpointId/history', () =>
        HttpResponse.json({ data: [historyEntry(url, {})] })),
    )
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, url)

    expect(screen.getByText(/different path/)).toBeInTheDocument()
    expect(useUIStore.getState().requestDrafts[ep1.id].url).toBe('/users')
  })

  it('shows nothing changed and no footer when the only recorded value is the kept auth header', async () => {
    const user = userEvent.setup()
    const url = 'https://api.example.com/v1/users'
    server.use(
      http.get('http://localhost:8000/api/endpoints/:endpointId/history', () =>
        HttpResponse.json({ data: [historyEntry(url, { Authorization: '[redacted]' })] })),
    )
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, url)

    expect(screen.getByText('Loaded from History: nothing changed.')).toBeInTheDocument()
    expect(screen.getByText("The Authorization header is hidden in History, so the endpoint's own auth is still used.")).toBeInTheDocument()
    expect(screen.getByText('Nothing else was different.')).toBeInTheDocument()
    expect(useUIStore.getState().requestDrafts[ep1.id].url).toBe('/users')
    expect(screen.queryByText(/The response below is from your last Send/)).not.toBeInTheDocument()
  })

  it('says the response below is the last Send\'s when the tab already has one', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    act(() => useExecutionStore.getState().setSuccess(ep1.id, { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 5 }))

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')

    expect(screen.getByText('The response below is from your last Send. Nothing is sent until you press Send.')).toBeInTheDocument()
  })

  it('keeps the restored draft when the endpoint is refetched with a newer updated_at (the load marks the tab unsaved)', async () => {
    const user = userEvent.setup()
    const rendered = renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    expect(useUIStore.getState().saveStatus[ep1.id]).not.toBe('unsaved')

    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText('https://api.example.com/v1/users?page=2'))
    act(() => {
      rendered.queryClient.setQueryData(
        endpointListQueryKey(projectId),
        mockEndpoints.map((e) => (e.id === ep1.id ? { ...e, updated_at: '2030-01-01T00:00:00.000000Z' } : e)),
      )
    })
    await user.click(screen.getByRole('button', { name: /Load into Run/ }))

    expect(await screen.findByText('Parameter page: added with the value 2')).toBeInTheDocument()
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved')
    expect(useUIStore.getState().requestDrafts[ep1.id].url).toBe('/users?page=2')
    expect(screen.getByLabelText('Request URL')).toHaveValue('/users?page=2')
  })

  it('hides the note on Dismiss', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')
    expect(screen.getByText('Parameter page: added with the value 2')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Dismiss the History load note' }))
    expect(screen.queryByText('Parameter page: added with the value 2')).not.toBeInTheDocument()
  })

  it('hides the note on the next Send', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')
    expect(screen.getByText('Parameter page: added with the value 2')).toBeInTheDocument()

    act(() => useExecutionStore.getState().setLoading(ep1.id))
    expect(screen.queryByText('Parameter page: added with the value 2')).not.toBeInTheDocument()
  })

  it('stays hidden after a failed Send when the tab had no response at load time', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')
    expect(screen.getByText('Parameter page: added with the value 2')).toBeInTheDocument()

    act(() => useExecutionStore.getState().setLoading(ep1.id))
    act(() => useExecutionStore.getState().setError(ep1.id, 'Network error'))
    expect(screen.queryByText('Parameter page: added with the value 2')).not.toBeInTheDocument()
  })

  it('stays hidden after an error that never set loading (an unresolvable URL)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')
    act(() => useExecutionStore.getState().setError(ep1.id, 'Unresolved variable'))
    expect(screen.queryByText('Parameter page: added with the value 2')).not.toBeInTheDocument()
  })
})

// ── History → Open in new tab ───────────────────────────────────────────────

describe('WorkspacePage — History tabs', () => {
  const projectId = mockProjects[0].id
  const ep1 = mockEndpoints[0]
  const rowId = '01HISTORY0000000000000009'
  const tabId = `history:${rowId}`
  const url = 'https://api.example.com/v1/users?page=2'
  const row = {
    id: rowId,
    endpoint_id: ep1.id,
    kind: 'request',
    method: 'GET',
    url,
    request_headers: { Authorization: '[redacted]', 'X-Trace': 'abc' },
    request_body: null,
    response_status_code: 200,
    response_headers: { 'content-type': 'application/json' },
    response_body: '{"ok":true}',
    duration_ms: 12,
    auth_login_name: 'Seller',
    sent_by: 'user-ana',
    sent_by_name: 'Ana',
    created_at: '2026-11-08T14:02:00Z',
  }
  const historyUrl = 'http://localhost:8000/api/endpoints/:endpointId/history'
  let targetHostCalls = 0

  beforeEach(() => {
    resetUIStore()
    targetHostCalls = 0
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: ep1.id, endpointId: ep1.id, projectId }],
      activeTabId: ep1.id,
      isCreatingProject: false,
    })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    server.use(
      http.get(historyUrl, () => HttpResponse.json({ data: [row] })),
      http.all('https://api.example.com/*', () => {
        targetHostCalls += 1
        return HttpResponse.json({})
      }),
    )
  })

  async function openRowInNewTab(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText(url))
    await user.click(screen.getByRole('button', { name: /Open in new tab/ }))
  }

  it('opens the recording in its own tab without calling the target host, with the strip, the response and no Send', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await openRowInNewTab(user)

    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))
    expect(await screen.findByText(/sent by Ana · login Seller · not sent again/)).toBeInTheDocument()
    expect(screen.getByLabelText('Request URL')).toHaveValue(url)
    expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument()
    expect(await screen.findByText('200')).toBeInTheDocument()
    expect(await screen.findByText(/ok/)).toBeInTheDocument()
    expect(useExecutionStore.getState().tabs[tabId]?.response?.status).toBe(200)
    expect(targetHostCalls).toBe(0)
  })

  it('shows the History icon, the screen-reader prefix and the endpoint-and-time label on the tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await openRowInNewTab(user)

    const historyTab = await screen.findByRole('tab', { name: new RegExp(`History:.*${ep1.name || ep1.path} \u00B7 `) })
    expect(historyTab).toBeInTheDocument()
    expect(historyTab.querySelector('svg.lucide-history')).not.toBeNull()
  })

  it('falls back to "History of <endpoint>" on the tab while its row is not in the list', async () => {
    server.use(http.get(historyUrl, () => HttpResponse.json({ data: [] })))
    useUIStore.setState({
      openTabs: [
        { type: 'endpoint' as const, id: ep1.id, endpointId: ep1.id, projectId },
        { type: 'history' as const, id: tabId, endpointId: ep1.id, projectId, historyEntryId: rowId },
      ],
      activeTabId: tabId,
    })
    renderWithProviders(<WorkspacePage />)

    expect(await screen.findByRole('tab', { name: new RegExp(`History:.*History of ${ep1.name || ep1.path}`) })).toBeInTheDocument()
  })

  it('does not send on Ctrl+Enter in the URL field and keeps the recorded response', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))

    const field = await screen.findByLabelText('Request URL')
    await user.click(field)
    await user.keyboard('{Control>}{Enter}{/Control}')

    expect(targetHostCalls).toBe(0)
    expect(useExecutionStore.getState().tabs[tabId]?.status).toBe('success')
    expect(useExecutionStore.getState().tabs[tabId]?.response?.status).toBe(200)
  })

  it('does not open the cURL editor with Ctrl+E on a History tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))

    await user.click(await screen.findByLabelText('Request URL'))
    await user.keyboard('{Control>}e{/Control}')

    expect(screen.queryByRole('button', { name: /Apply & Exit/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Request URL')).toBeInTheDocument()
  })

  it('offers no way to write the endpoint contract from a History tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))
    expect(await screen.findByText('200')).toBeInTheDocument()

    expect(screen.queryByText('Save this response shape as your contract?')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save as Resource' })).not.toBeInTheDocument()
  })

  it('Save as Example from a History tab keeps the recorded request, not only the response', async () => {
    const user = userEvent.setup()
    let saved: Record<string, unknown> | null = null
    server.use(http.post('http://localhost:8000/api/endpoints/:endpointId/examples', async ({ request }) => {
      saved = (await request.json()) as Record<string, unknown>
      return HttpResponse.json({ data: { id: 'ex-1', endpoint_id: ep1.id, ...saved } }, { status: 201 })
    }))
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))

    await user.click(await screen.findByRole('button', { name: 'Save as example' }))
    await user.type(await screen.findByLabelText('Example name'), 'From history')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(saved).not.toBeNull())
    expect(saved).toMatchObject({
      name: 'From history',
      request_method: 'GET',
      request_url: url,
      response_status_code: 200,
    })
    expect((saved as unknown as { request_headers: Record<string, string> }).request_headers['X-Trace']).toBe('abc')
  })

  it('opens the same row again by focusing its tab, not by adding another', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))

    act(() => useUIStore.getState().setActiveTab(ep1.id))
    await openRowInNewTab(user)

    expect(useUIStore.getState().openTabs.filter((t) => t.type === 'history')).toHaveLength(1)
    expect(useUIStore.getState().activeTabId).toBe(tabId)
  })

  it('keeps the masked Authorization value masked in the Headers tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))

    await user.click((await screen.findAllByRole('tab', { name: /^Headers/ }))[0])

    expect(await screen.findByDisplayValue('Authorization')).toBeInTheDocument()
    expect(screen.getByDisplayValue('[redacted]')).toBeInTheDocument()
    expect(useUIStore.getState().requestDrafts[tabId].headers.find((h) => h.key === 'Authorization')?.value).toBe('[redacted]')
  })

  it("keeps edits in the tab's own draft and leaves the endpoint's draft and save status alone", async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    const endpointDraft = useUIStore.getState().requestDrafts[ep1.id]
    const endpointStatus = useUIStore.getState().saveStatus[ep1.id]
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))

    const field = await screen.findByLabelText('Request URL')
    await user.clear(field)
    await user.type(field, 'https://api.example.com/v1/other')

    expect(useUIStore.getState().requestDrafts[tabId].url).toBe('https://api.example.com/v1/other')
    expect(useUIStore.getState().requestDrafts[ep1.id]).toEqual(endpointDraft)
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe(endpointStatus)
    expect(useUIStore.getState().saveStatus[tabId]).toBeUndefined()
    expect(targetHostCalls).toBe(0)
  })

  it('has no Open in new tab on a token request row', async () => {
    const user = userEvent.setup()
    server.use(http.get(historyUrl, () => HttpResponse.json({ data: [{ ...row, kind: 'oauth2_token' }] })))
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText(url))

    expect(screen.queryByRole('button', { name: /Open in new tab/ })).not.toBeInTheDocument()
  })

  it('shows the failure message for a row that never got a response', async () => {
    const user = userEvent.setup()
    server.use(http.get(historyUrl, () => HttpResponse.json({ data: [{ ...row, response_status_code: 0 }] })))
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await openRowInNewTab(user)

    expect((await screen.findAllByText(/failed before a response arrived/)).length).toBeGreaterThan(0)
    expect(useExecutionStore.getState().tabs[tabId]?.status).toBe('error')
  })

  describe('with a tab already open', () => {
    beforeEach(() => {
      useUIStore.setState({
        openTabs: [
          { type: 'endpoint' as const, id: ep1.id, endpointId: ep1.id, projectId },
          { type: 'history' as const, id: tabId, endpointId: ep1.id, projectId, historyEntryId: rowId },
        ],
        activeTabId: tabId,
      })
    })

    it('says the row is no longer available when History no longer holds it', async () => {
      server.use(http.get(historyUrl, () => HttpResponse.json({ data: [] })))
      renderWithProviders(<WorkspacePage />)

      expect(await screen.findByText(/This History row is no longer available/)).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Open endpoint' }).length).toBeGreaterThan(0)
    })

    it('says the row could not be loaded on a server error and Retry loads it again', async () => {
      const user = userEvent.setup()
      let calls = 0
      server.use(http.get(historyUrl, () => {
        calls += 1
        return calls === 1 ? HttpResponse.json({ message: 'boom' }, { status: 500 }) : HttpResponse.json({ data: [row] })
      }))
      renderWithProviders(<WorkspacePage />)

      expect(await screen.findByText(/This History row could not be loaded/, undefined, { timeout: 5000 })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Retry' }))

      expect(await screen.findByText(/not sent again/)).toBeInTheDocument()
    })

    it('shows a loading line while History is still loading', async () => {
      server.use(http.get(historyUrl, async () => {
        await new Promise(() => {})
        return HttpResponse.json({ data: [] })
      }))
      renderWithProviders(<WorkspacePage />)

      expect(await screen.findByText('Loading this History row…')).toBeInTheDocument()
    })
  })
})
