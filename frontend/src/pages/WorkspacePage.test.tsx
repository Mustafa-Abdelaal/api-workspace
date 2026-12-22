import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, act, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useSearchParams } from 'react-router-dom'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, setChosenNoEnvironment } from '@/lib/store'
import { mockUser, mockProjects, mockEndpoints, mockScenarioSuites, mockCreatedProjectId, mockCreatedEndpointId, mockCreatedScenarioSuiteId, mockExamples, mockResources, syncedProjectIntegrationsHandler } from '@/test/handlers'
import type { CreateScenarioSuitePayload, ScenarioSuite } from '@/types/scenario'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { useExecutionStore } from '@/stores/executionStore'
import { WorkspacePage } from './WorkspacePage'
import { toast } from 'sonner'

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

  it('Skip to request link precedes the top bar', () => {
    renderWithProviders(<WorkspacePage />)
    const link = screen.getByRole('link', { name: 'Skip to request' })
    const topBar = screen.getByText('POSTBOY')
    expect(link.compareDocumentPosition(topBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows the user email in the top bar account menu', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(await screen.findByText(mockUser.email)).toBeInTheDocument()
  })

  it('renders the project switcher in the sidebar', async () => {
    renderWithProviders(<WorkspacePage />)
    expect(document.querySelector('[data-focus-area="sidebar"]')).not.toBeNull()
    expect(document.querySelector('[data-focus-area="main"]')).not.toBeNull()
    expect(await screen.findByRole('button', { name: /^Switch project/ })).toBeInTheDocument()
  })

  it('lists every project in the switcher after loading', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await user.click(await screen.findByRole('button', { name: /^Switch project/ }))
    expect(await screen.findByRole('menuitem', { name: 'Alpha API' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Beta Service' })).toBeInTheDocument()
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

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))

    await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
  })

  it('shows "Logging out…" on the account menu while the logout request is in flight', async () => {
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
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))

    // Request is still pending — the account menu button reflects the in-flight state
    expect(await screen.findByRole('button', { name: 'Logging out…' })).toBeDisabled()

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
    expect(within(screen.getByRole('group', { name: 'Get started' })).getByRole('button', { name: 'New endpoint' })).toBeInTheDocument()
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

    await user.click(within(screen.getByRole('group', { name: 'Get started' })).getByRole('button', { name: 'New endpoint' }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'New Endpoint' })).toBeInTheDocument()
  })

  // UX-workspace-empty-state-cards: the New workflow card opens a blank workflow tab in edit mode.
  // The view-only and Import cards are tested in WorkspaceEmptyScreen.test.tsx.
  it('the empty-state New workflow card opens a new workflow tab', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      openTabs: [],
      activeTabId: null,
    })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())

    await user.click(within(screen.getByRole('group', { name: 'Get started' })).getByRole('button', { name: 'New workflow' }))

    const tab = useUIStore.getState().openTabs.find((t) => t.type === 'scenario')
    expect(tab?.projectId).toBe(mockProjects[0].id)
    expect(useUIStore.getState().activeTabId).toBe(tab?.id)
    expect(useUIStore.getState().activeScenarioTabViewMode[tab!.id]).toBe('edit')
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

    await user.click(within(screen.getByRole('group', { name: 'Get started' })).getByRole('button', { name: 'New endpoint' }))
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
    await waitFor(() => expect(screen.getByText('Choose project')).toBeInTheDocument())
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
    await userEvent.click(await screen.findByRole('button', { name: 'Synced' }))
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

    // The list has loaded: the switcher offers a choice, since the held project isn't in it.
    await waitFor(() => expect(screen.getByText('Choose project')).toBeInTheDocument())
    expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[1].id)
  })

  it('does not auto-select when more than one project exists', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Choose project')).toBeInTheDocument())
    expect(useUIStore.getState().selectedProjectId).toBeNull()
    expect(screen.getByText('Select a project')).toBeInTheDocument()
  })

  it('opens the one project besides the official Postboy API project', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[1], is_official: true }, mockProjects[0]] }),
      ),
    )
    renderWithProviders(<WorkspacePage />)

    await waitFor(() => expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[0].id))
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
      expect(screen.getByRole('heading', { name: 'No contract yet' })).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /build from the request body/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /build from the last response/i })).toBeInTheDocument()
  })

  it('"See examples" on a synced endpoint with no response shape opens the Examples view', async () => {
    const user = userEvent.setup()
    const imported = { ...mockEndpoints[0], source: { key: 'GET /users', removed_at: null } }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: mockEndpoints.filter((e) => e.project_id === imported.project_id).map((e) => (e.id === imported.id ? imported : e)) }),
      ),
      syncedProjectIntegrationsHandler(),
      http.get(`${API}/endpoints/:endpointId/dto`, () =>
        HttpResponse.json({ message: 'Not Found.' }, { status: 404 }),
      ),
    )
    renderWithProviders(<WorkspacePage />)
    await user.click(screen.getByRole('tab', { name: 'Contract' }))

    expect(await screen.findByText('The code defines no response shape yet')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /see examples/i }))

    expect(screen.getByRole('tab', { name: 'Examples' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Contract' })).toHaveAttribute('aria-selected', 'false')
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

  it('hides the sidebar, tab bar, tab row, summary card and Variables panel while the response is full screen, and brings them back', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ globalVariablesPanelOpen: true })
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tablist', { name: 'Endpoint view mode' })).toBeVisible()
    expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Full screen' }))

    expect(screen.getByRole('region', { name: 'Response full screen' })).toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Endpoint view mode' })).not.toBeInTheDocument()
    expect(screen.queryByText('List all users')).not.toBeInTheDocument()
    expect(document.querySelector('aside')).toHaveAttribute('hidden')
    expect(screen.queryByRole('tablist', { name: 'Open endpoints' })).not.toBeInTheDocument()
    expect(screen.queryByRole('separator', { name: 'Resize variables panel' })).not.toBeInTheDocument()

    await user.keyboard('{Escape}')

    expect(screen.getByRole('tablist', { name: 'Endpoint view mode' })).toBeInTheDocument()
    expect(screen.getByText('List all users')).toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument()
    expect(document.querySelector('aside')).not.toHaveAttribute('hidden')
    expect(screen.getByRole('separator', { name: 'Resize variables panel' })).toBeInTheDocument()
  })

  it('leaves full screen when the Variables panel is asked for', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBe(true)

    act(() => { useUIStore.getState().toggleGlobalVariablesPanel() })

    await waitFor(() => expect(useUIStore.getState().responseFullScreen[ep1.id]).toBeUndefined())
    expect(screen.getByRole('separator', { name: 'Resize variables panel' })).toBeInTheDocument()
  })

  it('Alt+Shift+F turns the full-screen response on and off', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()

    fireEvent.keyDown(document, { key: 'Í', code: 'KeyF', altKey: true, shiftKey: true })
    await waitFor(() => expect(useUIStore.getState().responseFullScreen[ep1.id]).toBe(true))

    fireEvent.keyDown(document, { key: 'Í', code: 'KeyF', altKey: true, shiftKey: true })
    await waitFor(() => expect(useUIStore.getState().responseFullScreen[ep1.id]).toBeUndefined())
  })

  it('Alt+Shift+\\ splits the active tab off, Alt+Shift+P moves between the panes', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    act(() => {
      useUIStore.getState().openScratchpad()
      useUIStore.getState().setActiveTab(ep1.id)
    })

    fireEvent.keyDown(document, { key: '»', code: 'Backslash', altKey: true, shiftKey: true })
    expect(useUIStore.getState().split).toMatchObject({ direction: 'right', secondIds: [ep1.id] })

    fireEvent.keyDown(document, { key: '∏', code: 'KeyP', altKey: true, shiftKey: true })
    expect(useUIStore.getState().split?.focused).toBe('first')
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-pane', 'first'))
  })

  it('Alt+N opens another quick request with the cursor in its address; Alt+Shift+N is still New project', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()

    fireEvent.keyDown(document, { key: '˜', code: 'KeyN', altKey: true })
    fireEvent.keyDown(document, { key: '˜', code: 'KeyN', altKey: true })
    fireEvent.keyDown(document, { key: '˜', code: 'KeyN', altKey: true, repeat: true })
    const quick = useUIStore.getState().openTabs.filter((t) => t.type === 'scratchpad')
    expect(quick).toHaveLength(2)
    expect(useUIStore.getState().activeTabId).toBe(quick[1].id)
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveFocus())
    expect(useUIStore.getState().isCreatingProject).toBe(false)

    fireEvent.keyDown(document, { key: 'N', code: 'KeyN', altKey: true, shiftKey: true })
    expect(useUIStore.getState().isCreatingProject).toBe(true)
    expect(useUIStore.getState().openTabs.filter((t) => t.type === 'scratchpad')).toHaveLength(2)
  })

  it('Alt+Shift+- splits down, while on a Mac \\ and - are left to type in a text field', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    act(() => {
      useUIStore.getState().openScratchpad()
      useUIStore.getState().setActiveTab(ep1.id)
    })
    const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
    const input = document.createElement('input')
    document.body.appendChild(input)

    fireEvent.keyDown(input, { key: '»', code: 'Backslash', altKey: true, shiftKey: true })
    fireEvent.keyDown(input, { key: '—', code: 'Minus', altKey: true, shiftKey: true })
    expect(useUIStore.getState().split).toBeNull()

    fireEvent.keyDown(document, { key: '—', code: 'Minus', altKey: true, shiftKey: true })
    expect(useUIStore.getState().split).toMatchObject({ direction: 'down', secondIds: [ep1.id] })
    input.remove()
    platform.mockRestore()
  })

  it('Alt+Shift+1 to 4 switch the endpoint view (Run, Contract, Examples, History), matched by key code', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    const selectedView = () => screen.getAllByRole('tab', { selected: true }).map((t) => t.textContent)
    expect(selectedView()).toContain('Run')

    fireEvent.keyDown(document, { key: '@', code: 'Digit2', altKey: true, shiftKey: true })
    await waitFor(() => expect(selectedView()).toContain('Contract'))
    fireEvent.keyDown(document, { key: '€', code: 'Digit3', altKey: true, shiftKey: true })
    await waitFor(() => expect(selectedView()).toContain('Examples'))
    fireEvent.keyDown(document, { key: '⁄', code: 'Digit4', altKey: true, shiftKey: true })
    await waitFor(() => expect(selectedView()).toContain('History'))
    fireEvent.keyDown(document, { key: '!', code: 'Digit1', altKey: true, shiftKey: true })
    await waitFor(() => expect(selectedView()).toContain('Run'))
  })

  it('Alt+Shift+2 from a full-screen response shows the Contract view with the sidebar', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBe(true)

    fireEvent.keyDown(document, { key: '@', code: 'Digit2', altKey: true, shiftKey: true })

    await waitFor(() => expect(screen.getByRole('tab', { name: 'Contract' })).toHaveAttribute('aria-selected', 'true'))
    expect(document.querySelector('aside')).not.toHaveAttribute('hidden')
  })

  it('opening the new-project form leaves full screen so the sidebar form is visible', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBe(true)

    act(() => { useUIStore.getState().setIsCreatingProject(true) })

    await waitFor(() => expect(useUIStore.getState().responseFullScreen[ep1.id]).toBeUndefined())
    expect(document.querySelector('aside')).not.toHaveAttribute('hidden')
  })

  it('Search everywhere\'s New folder request leaves full screen so the new row is visible', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBe(true)

    act(() => useUIStore.getState().requestNewFolder('p1'))

    await waitFor(() => expect(useUIStore.getState().responseFullScreen[ep1.id]).toBeUndefined())
    expect(document.querySelector('aside')).not.toHaveAttribute('hidden')
  })

  it('leaves full screen first when Ctrl+K asks for the sidebar search, so the search is not opened in a hidden sidebar', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBe(true)

    await user.keyboard('{Control>}k{/Control}')

    await waitFor(() => expect(useUIStore.getState().responseFullScreen[ep1.id]).toBeUndefined())
    expect(document.querySelector('aside')).not.toHaveAttribute('hidden')
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()
  })

  it('the top bar Variables button leaves full screen and shows the panel when the panel was already open', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ globalVariablesPanelOpen: true })
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('button', { name: 'Full screen' }))
    const toggle = screen.getByRole('button', { name: 'Toggle variables panel' })
    // The panel is hidden in full screen, so it is not announced as open.
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    await user.click(toggle)

    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBeUndefined()
    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()
    expect(screen.getByRole('separator', { name: 'Resize variables panel' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('leaves full screen for every request to show the Variables panel, also when the panel was already open', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ globalVariablesPanelOpen: true })
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBe(true)

    act(() => { useUIStore.getState().showGlobalVariablesPanel() })

    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBeUndefined()
    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
    expect(await screen.findByRole('tablist', { name: 'Endpoint view mode' })).toBeVisible()
  })

  it('leaves full screen when a response field\'s "View in contract" is followed, so Run shows the chrome again', async () => {
    const user = userEvent.setup()
    const withResource = { ...ep1, resource_id: mockResources[0].id }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: mockEndpoints.filter((e) => e.project_id === ep1.project_id).map((e) => (e.id === ep1.id ? withResource : e)) }),
      ),
    )
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    act(() => useExecutionStore.getState().setSuccess(ep1.id, { status: 200, statusText: 'OK', headers: {}, body: '{"name":"Alice"}', durationMs: 5 }))
    await user.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(screen.getByRole('region', { name: 'Response full screen' })).toBeInTheDocument()

    const nameRow = await screen.findByRole('treeitem', { name: /^name/ })
    act(() => nameRow.focus())
    await user.click(await screen.findByRole('button', { name: 'View in contract' }))

    await waitFor(() => expect(useUIStore.getState().responseFullScreen[ep1.id]).toBeUndefined())
    // The field's manager opens over the Contract view; closing it is part of walking back.
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    const viewModes = await screen.findByRole('tablist', { name: 'Endpoint view mode' })
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()

    await user.click(within(viewModes).getByRole('tab', { name: /run/i }))

    expect(screen.getByRole('tablist', { name: 'Endpoint view mode' })).toBeVisible()
    expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()
  })

  it('keeps the Variables panel mounted but hidden in full screen, so its unsaved rows survive', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ globalVariablesPanelOpen: true })
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()
    const handle = document.querySelector('[aria-label="Resize variables panel"]')
    expect(handle).not.toBeNull()

    await user.click(screen.getByRole('button', { name: 'Full screen' }))

    expect(document.querySelector('[aria-label="Resize variables panel"]')).toBe(handle)
    expect(handle?.closest('[hidden]')).not.toBeNull()
  })

  it('the Base URL chip\'s "Edit in Project Settings" link lands on Overview with the Base URL field focused (2026-10-11 UX audit)', async () => {
    // The project's settings were last left on Members — the link must still land on Overview.
    // (With no Base URL the chip's popover is a field instead; this link is for a project that has one.)
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: mockProjects.map((p) => (p.id === projectId ? { ...p, base_url: 'https://api.example.com' } : p)) }),
      ),
    )
    useUIStore.setState({ activeProjectSettingsSubTab: { [projectId]: 'members' } })
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitForEndpointLoaded()

    await user.click(await screen.findByRole('button', { name: /^Base URL:/ }))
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

    // The lock shows from the moment the endpoint opens, before any edit is made.
    await screen.findByText('View only')

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.click(await screen.findByRole('option', { name: 'POST' }))

    expect(screen.getByText('View only')).toBeInTheDocument()
    expect(document.querySelector('[data-slot="unsaved-dot"]')).toBeNull()
    expect(Object.values(useUIStore.getState().saveStatus)).not.toContain('unsaved')
    expect(screen.queryByLabelText('Unsaved changes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    // The summary card's auth "(unsaved)" mark is gated on edit rights, so a viewer
    // never sees it either.
    expect(screen.queryByText(/\(unsaved\)/)).not.toBeInTheDocument()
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

  it('Alt+Shift+] and Alt+Shift+[ step to the next and previous open tab, wrapping round', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    fireEvent.keyDown(document, { key: '’', code: 'BracketRight', altKey: true, shiftKey: true })
    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[1].id)
    fireEvent.keyDown(document, { key: '’', code: 'BracketRight', altKey: true, shiftKey: true })
    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[0].id)
    fireEvent.keyDown(document, { key: '”', code: 'BracketLeft', altKey: true, shiftKey: true })
    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[1].id)
  })

  it('Alt+Shift+E opens the New Endpoint dialog for an editor', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    await waitFor(() => expect(screen.getAllByText('Alpha API').length).toBeGreaterThan(0))

    fireEvent.keyDown(document, { key: 'Ë', code: 'KeyE', altKey: true, shiftKey: true })

    expect(await screen.findByRole('dialog', { name: /new endpoint/i })).toBeInTheDocument()
  })

  it('Search everywhere\'s New endpoint request opens the dialog for an editor, and a count from before mounting does not replay', async () => {
    useUIStore.setState({ newEndpointTrigger: 3 })
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    await waitFor(() => expect(screen.getAllByText('Alpha API').length).toBeGreaterThan(0))
    expect(screen.queryByRole('dialog', { name: /new endpoint/i })).not.toBeInTheDocument()

    act(() => useUIStore.getState().triggerNewEndpoint())

    expect(await screen.findByRole('dialog', { name: /new endpoint/i })).toBeInTheDocument()
  })

  it('a view-only member\'s New endpoint request and Alt+Shift+E open nothing', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: mockProjects.map((p) => ({ ...p, my_can_edit: false })) }),
      ),
    )
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    await waitFor(() => expect(screen.getAllByText('Alpha API').length).toBeGreaterThan(0))

    const info = vi.spyOn(toast, 'info').mockImplementation(() => 'id')
    act(() => useUIStore.getState().triggerNewEndpoint())
    fireEvent.keyDown(document, { key: 'Ë', code: 'KeyE', altKey: true, shiftKey: true })

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('dialog', { name: /new endpoint/i })).not.toBeInTheDocument()
    expect(info).toHaveBeenCalledWith("View only: can't add endpoints here")
    info.mockRestore()
  })

  it('Alt+Shift+E says to open a project first when none is open', async () => {
    useUIStore.setState({ selectedProjectId: null, openTabs: [], activeTabId: null })
    const info = vi.spyOn(toast, 'info').mockImplementation(() => 'id')
    renderWithProviders(<WorkspacePage />)

    fireEvent.keyDown(document, { key: 'Ë', code: 'KeyE', altKey: true, shiftKey: true })

    expect(info).toHaveBeenCalledWith('Open a project first')
    expect(screen.queryByRole('dialog', { name: /new endpoint/i })).not.toBeInTheDocument()
    info.mockRestore()
  })

  it('on a Mac, Option+Shift+2 and ] in a text field type their character, while the letter chord E still fires', async () => {
    const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    await waitFor(() => expect(screen.getAllByText('Alpha API').length).toBeGreaterThan(0))
    const input = document.createElement('input')
    document.body.appendChild(input)
    const activeBefore = useUIStore.getState().activeTabId

    const digit = new KeyboardEvent('keydown', { key: '€', code: 'Digit2', altKey: true, shiftKey: true, bubbles: true, cancelable: true })
    input.dispatchEvent(digit)
    const bracket = new KeyboardEvent('keydown', { key: '’', code: 'BracketRight', altKey: true, shiftKey: true, bubbles: true, cancelable: true })
    input.dispatchEvent(bracket)

    expect(digit.defaultPrevented).toBe(false)
    expect(bracket.defaultPrevented).toBe(false)
    expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'true')
    expect(useUIStore.getState().activeTabId).toBe(activeBefore)

    const letter = new KeyboardEvent('keydown', { key: '´', code: 'KeyE', altKey: true, shiftKey: true, bubbles: true, cancelable: true })
    input.dispatchEvent(letter)

    expect(letter.defaultPrevented).toBe(true)
    expect(await screen.findByRole('dialog', { name: /new endpoint/i })).toBeInTheDocument()
    input.remove()
    platform.mockRestore()
  })

  it('Alt+Shift+E stays quiet while the project list is still loading', async () => {
    server.use(http.get(`${API}/projects`, () => new Promise(() => {})))
    const info = vi.spyOn(toast, 'info').mockImplementation(() => 'id')
    renderWithProviders(<WorkspacePage />)

    fireEvent.keyDown(document, { key: 'Ë', code: 'KeyE', altKey: true, shiftKey: true })

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(info).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: /new endpoint/i })).not.toBeInTheDocument()
    info.mockRestore()
  })

  it('Alt+Shift+E says to open a project first when the project list failed to load', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })))
    const info = vi.spyOn(toast, 'info').mockImplementation(() => 'id')
    renderWithProviders(<WorkspacePage />)
    await new Promise((resolve) => setTimeout(resolve, 100))

    fireEvent.keyDown(document, { key: 'Ë', code: 'KeyE', altKey: true, shiftKey: true })

    expect(info).toHaveBeenCalledWith('Open a project first')
    expect(screen.queryByRole('dialog', { name: /new endpoint/i })).not.toBeInTheDocument()
    info.mockRestore()
  })

  it('Alt+W closes the active tab when more than one is open', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const before = useUIStore.getState().openTabs.length
    expect(before).toBeGreaterThan(1)

    fireEvent.keyDown(document, { key: '∑', code: 'KeyW', altKey: true })

    await waitFor(() => expect(useUIStore.getState().openTabs.length).toBe(before - 1))
  })

  it('Alt+Shift+W reopens the tab that was just closed', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())
    const before = useUIStore.getState().openTabs.map((t) => t.id)
    expect(before.length).toBeGreaterThan(1)
    const closing = useUIStore.getState().activeTabId as string
    act(() => useUIStore.getState().closeTab(closing))
    expect(useUIStore.getState().openTabs).toHaveLength(before.length - 1)

    fireEvent.keyDown(document, { key: '„', code: 'KeyW', altKey: true, shiftKey: true })

    await waitFor(() => expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual(before))
    expect(useUIStore.getState().activeTabId).toBe(closing)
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

  it("Ctrl+O and Cmd+O open the Import dialog, and the browser's Open file is prevented", async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument())

    expect(fireEvent.keyDown(document, { key: 'o', ctrlKey: true })).toBe(false)
    expect(useUIStore.getState().importEntrypointTrigger).toBe(1)
    fireEvent.keyDown(document, { key: 'o', metaKey: true })
    expect(useUIStore.getState().importEntrypointTrigger).toBe(2)
    fireEvent.keyDown(document, { key: 'O', ctrlKey: true, shiftKey: true })
    expect(useUIStore.getState().importEntrypointTrigger).toBe(2)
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
    // An unsaved Workflow tab's id is a dashed UUID (crypto.randomUUID()); a non-UUID id is
    // treated as a saved Workflow and closed once the suite list loads (ScenarioTabView).
    const tempTabId = crypto.randomUUID()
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
    // A new Workflow lands on its Run view; the Edit view is one tab away.
    await waitFor(() => expect(useUIStore.getState().activeScenarioTabViewMode[mockCreatedScenarioSuiteId]).toBe('run'))
    fireEvent.click(await screen.findByRole('tab', { name: /edit/i }))
    await waitFor(() => expect(screen.getByText('Edit Workflow')).toBeInTheDocument())
    expect(screen.getByDisplayValue('Checkout Flow')).toBeInTheDocument()
    // The saved step opens closed, as every saved step does: its summary row names it.
    expect(screen.getByText('Place Order')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))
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

  it('full screen on an Example tab hides its header and the workspace chrome and shows the request editors once', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    expect(await screen.findByText('Edits here aren’t saved to the endpoint')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Full screen' }))

    expect(screen.getByRole('region', { name: 'Response full screen' })).toBeInTheDocument()
    expect(screen.queryByText('Edits here aren’t saved to the endpoint')).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Open endpoints' })).not.toBeInTheDocument()
    expect(document.querySelector('aside')).toHaveAttribute('hidden')
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)

    await user.keyboard('{Escape}')
    expect(await screen.findByText('Edits here aren’t saved to the endpoint')).toBeInTheDocument()
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)
  })

  it('closes an Example tab whose example no longer exists', async () => {
    server.use(http.get('http://localhost:8000/api/endpoints/:endpointId/examples', () => HttpResponse.json({ data: [] })))
    renderWithProviders(<WorkspacePage />)

    await waitFor(() => expect(useUIStore.getState().openTabs.some((t) => t.id === exampleTab.id)).toBe(false))
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([ep1.id])
  })
})

// ── Scratchpad ───────────────────────────────────────────────────────────────

describe('WorkspacePage — Scratchpad full screen', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
  })

  it('full screen on the Scratchpad hides the workspace chrome, keeps one editors strip and brings the chrome back on Esc', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      openTabs: [{ type: 'scratchpad' as const, id: 'scratchpad', endpointId: '', projectId: '' }],
      activeTabId: 'scratchpad',
      globalVariablesPanelOpen: true,
    })
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Full screen' }))

    expect(screen.getByRole('region', { name: 'Response full screen' })).toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Open endpoints' })).not.toBeInTheDocument()
    expect(document.querySelector('aside')).toHaveAttribute('hidden')
    expect(screen.queryByRole('separator', { name: 'Resize variables panel' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)

    await user.keyboard('{Escape}')
    expect(screen.getByRole('tablist', { name: 'Open endpoints' })).toBeInTheDocument()
    expect(document.querySelector('aside')).not.toHaveAttribute('hidden')
    expect(screen.getByRole('separator', { name: 'Resize variables panel' })).toBeInTheDocument()
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)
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

  const loadChip = () => screen.queryByRole('button', { name: /from loading\. Revert all/ })

  it("restores the entry onto the endpoint's own path, without the base URL or the redacted auth header, and says so with one chip", async () => {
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
    // One chip with the count; the sentences are in its hover, never on screen as a list.
    expect(await screen.findByRole('button', { name: '2 changes from loading. Revert all' })).toBeInTheDocument()
    const hover = screen.getByTitle(/Parameter page: added with the value 2/)
    expect(hover).toHaveAttribute('title', expect.stringContaining('Header X-Trace: added with the value abc'))
    expect(hover).toHaveAttribute('title', expect.stringContaining("The Authorization header is hidden in History, so the endpoint's own auth is still used."))
    // Screen readers hear the summary; nothing of it is visible as a line or a list.
    expect(screen.getByText(/^Loaded from History\./)).toHaveClass('sr-only')
    expect(screen.queryByText('Parameter page: added with the value 2')).not.toBeInTheDocument()
    expect(screen.queryByText(/The response below is from your last Send/)).not.toBeInTheDocument()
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

  it('marks the different-path warning with an icon and its sentence on hover, instead of a toast or a line', async () => {
    const user = userEvent.setup()
    const url = 'https://api.example.com/v1/accounts/7'
    server.use(
      http.get('http://localhost:8000/api/endpoints/:endpointId/history', () =>
        HttpResponse.json({ data: [historyEntry(url, {})] })),
    )
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, url)

    expect(await screen.findByTitle(/different path/)).toBeInTheDocument()
    expect(screen.queryByText(/different path/, { selector: 'p, div' })).not.toBeInTheDocument()
    expect(useUIStore.getState().requestDrafts[ep1.id].url).toBe('/users')
  })

  it('shows no chip but says what happened when the only recorded value is the kept auth header', async () => {
    const user = userEvent.setup()
    const url = 'https://api.example.com/v1/users'
    server.use(
      http.get('http://localhost:8000/api/endpoints/:endpointId/history', () =>
        HttpResponse.json({ data: [historyEntry(url, { Authorization: '[redacted]' })] })),
    )
    const info = vi.spyOn(toast, 'info')
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, url)

    expect(info).toHaveBeenCalledWith('Loaded. Hidden values were kept.')
    expect(loadChip()).not.toBeInTheDocument()
    expect(useUIStore.getState().requestDrafts[ep1.id].url).toBe('/users')
    info.mockRestore()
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

    expect(await screen.findByRole('button', { name: '2 changes from loading. Revert all' })).toBeInTheDocument()
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved')
    expect(useUIStore.getState().requestDrafts[ep1.id].url).toBe('/users?page=2')
    expect(screen.getByLabelText('Request URL')).toHaveValue('/users?page=2')
  })

  it('marks a value the load replaced with the old one struck through and a revert control, and the chip puts it all back', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    act(() => useUIStore.getState().setDraftUrl(ep1.id, '/users?page=1'))

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')

    await user.click((await screen.findAllByRole('tab', { name: /^Params/ }))[0])
    const revert = await screen.findByRole('button', { name: 'Revert parameter page' })
    const row = revert.closest('.group\\/mark') as HTMLElement
    expect(within(row).getByTitle('1')).toHaveClass('line-through')
    // A load compares against the tab as it was: nothing here says "the recording".
    expect(screen.getByRole('tab', { name: /^Params.*changed from the tab before the load/ })).toBeInTheDocument()
    expect(within(row).getByText('Changed from the tab before the load, was 1')).toBeInTheDocument()
    expect(revert).toHaveAttribute('title', 'Back to the value in the tab before the load')
    expect(screen.queryByText(/the recording/)).not.toBeInTheDocument()

    await user.click(revert)
    await waitFor(() => expect(useUIStore.getState().requestDrafts[ep1.id].url).toBe('/users?page=1'))

    act(() => useUIStore.getState().setDraftUrl(ep1.id, '/users?page=7'))
    await user.click(await screen.findByRole('button', { name: /from loading\. Revert all/ }))
    expect(useUIStore.getState().requestDrafts[ep1.id].url).toBe('/users?page=1')
  })

  it('clears the marks on Dismiss', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')
    expect(await screen.findByRole('button', { name: '2 changes from loading. Revert all' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Dismiss the History load mark' }))
    expect(loadChip()).not.toBeInTheDocument()
  })

  it('clears the marks on the next Send', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')
    expect(await screen.findByRole('button', { name: '2 changes from loading. Revert all' })).toBeInTheDocument()

    act(() => useExecutionStore.getState().setLoading(ep1.id))
    expect(loadChip()).not.toBeInTheDocument()
  })

  it('stays cleared after a failed Send', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')
    expect(await screen.findByRole('button', { name: '2 changes from loading. Revert all' })).toBeInTheDocument()

    act(() => useExecutionStore.getState().setLoading(ep1.id))
    act(() => useExecutionStore.getState().setError(ep1.id, 'Network error'))
    expect(loadChip()).not.toBeInTheDocument()
  })

  it('stays cleared after an error that never set loading (an unresolvable URL)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await loadEntry(user, 'https://api.example.com/v1/users?page=2')
    expect(await screen.findByRole('button', { name: '2 changes from loading. Revert all' })).toBeInTheDocument()
    act(() => useExecutionStore.getState().setError(ep1.id, 'Unresolved variable'))
    expect(loadChip()).not.toBeInTheDocument()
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

  it('opens the recording in its own tab without calling the target host, with the strip, the response and Send ready', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })

    await openRowInNewTab(user)

    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))
    // The facts are short: when, who, which login. Whether it was sent again is a chip, once it has been.
    expect(await screen.findByTitle(/^Recorded .*· Ana · Seller$/)).toBeInTheDocument()
    expect(screen.queryByText(/sent by Ana|not sent again/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Request URL')).toHaveValue(url)
    expect(screen.getByRole('button', { name: 'Send request' })).toBeInTheDocument()
    expect(await screen.findByText('200')).toBeInTheDocument()
    expect(await screen.findByText(/ok/)).toBeInTheDocument()
    expect(useExecutionStore.getState().tabs[tabId]?.response?.status).toBe(200)
    expect(targetHostCalls).toBe(0)
  })

  it('full screen on a History tab hides its header and the chrome, keeps the send choice and shows the editors once', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))
    expect(await screen.findByTitle(/^Recorded .*· Ana · Seller$/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Full screen' }))

    expect(screen.getByRole('region', { name: 'Response full screen' })).toBeInTheDocument()
    expect(screen.queryByTitle(/^Recorded .*· Ana · Seller$/)).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Open endpoints' })).not.toBeInTheDocument()
    expect(document.querySelector('aside')).toHaveAttribute('hidden')
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)
    expect(screen.getByRole('radiogroup', { name: 'Send to' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(await screen.findByTitle(/^Recorded .*· Ana · Seller$/)).toBeInTheDocument()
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

  it('sends nothing on opening, and Copy as cURL uses the recorded request until the tab sends one of its own', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))

    expect(targetHostCalls).toBe(0)
    expect(useExecutionStore.getState().tabs[tabId]?.status).toBe('success')
    expect(useExecutionStore.getState().tabs[tabId]?.lastExecutedRequest).toBe(useExecutionStore.getState().recordedEntries[tabId].request)
    expect(useExecutionStore.getState().tabs[tabId]?.lastExecutedRequest?.url).toBe(url)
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

    expect((await screen.findAllByText(/No response recorded/)).length).toBeGreaterThan(0)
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

      expect(await screen.findByText('Row no longer in History')).toBeInTheDocument()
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

      expect(await screen.findByText('Couldn’t load this row', undefined, { timeout: 5000 })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Retry' }))

      expect(await screen.findByTitle(/^Recorded /)).toBeInTheDocument()
    })

    it('shows a loading line while History is still loading', async () => {
      server.use(http.get(historyUrl, async () => {
        await new Promise(() => {})
        return HttpResponse.json({ data: [] })
      }))
      renderWithProviders(<WorkspacePage />)

      expect(await screen.findByText('Loading…')).toBeInTheDocument()
    })
  })
})

// ── History tab → Send as recorded, What changed, production guard ───────────

describe('WorkspacePage — History tab Send', () => {
  const projectId = mockProjects[0].id
  const ep1 = mockEndpoints[0]
  const rowId = '01HISTORY0000000000000010'
  const tabId = `history:${rowId}`
  const url = 'https://api.example.com/v1/users?page=2'
  const sendRow = {
    id: rowId,
    endpoint_id: ep1.id,
    kind: 'request',
    method: 'GET',
    url,
    request_headers: { 'X-Trace': 'abc' } as Record<string, string>,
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
  let historyRows: Array<Record<string, unknown>>
  let historyGets: number
  let saved: Array<Record<string, unknown>>
  let targetCalls: Array<{ url: string; headers: Headers }>
  let respond: () => Response | Promise<Response>

  beforeEach(() => {
    resetUIStore()
    historyRows = [sendRow]
    historyGets = 0
    saved = []
    targetCalls = []
    respond = () => HttpResponse.json({ result: 'second' })
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: ep1.id, endpointId: ep1.id, projectId }],
      activeTabId: ep1.id,
      isCreatingProject: false,
    })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    server.use(
      http.get(historyUrl, () => {
        historyGets += 1
        return HttpResponse.json({ data: historyRows })
      }),
      http.post(historyUrl, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>
        saved.push(body)
        historyRows = [] // the 50-row cap can prune the very row the tab was opened from
        return HttpResponse.json({ data: { id: 'new-row', endpoint_id: ep1.id, ...body, created_at: '2026-11-10T09:00:00Z' } }, { status: 201 })
      }),
      http.get(`${API}/projects/${projectId}/default-headers`, () =>
        HttpResponse.json({ data: [{ id: 'dh1', project_id: projectId, key: 'X-Project-Default', value: 'yes', order: 0, created_at: '', updated_at: '' }] }),
      ),
      http.all('https://api.example.com/*', ({ request }) => {
        targetCalls.push({ url: request.url, headers: request.headers })
        return respond()
      }),
    )
  })

  async function openRowInNewTab(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText(url))
    await user.click(screen.getByRole('button', { name: /Open in new tab/ }))
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))
  }

  async function renderAndOpen(user: ReturnType<typeof userEvent.setup>) {
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await openRowInNewTab(user)
    await screen.findByRole('button', { name: 'Send request' })
  }

  // Typing the long URL into the full page costs ~9 s on a loaded host, over vitest's 15 s default.
  it('sends the recorded request with the edits the tab holds, to the recorded host, and adds nothing of its own', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    const endpointDraft = useUIStore.getState().requestDrafts[ep1.id]
    expect(endpointDraft).toBeDefined()
    const field = await screen.findByLabelText('Request URL')
    await user.clear(field)
    await user.type(field, `${url}&extra=1`)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toBe(`${url}&extra=1`)
    expect(targetCalls[0].headers.get('x-trace')).toBe('abc')
    // As recorded: no project default header, no endpoint auth.
    expect(targetCalls[0].headers.get('x-project-default')).toBeNull()
    expect(targetCalls[0].headers.get('authorization')).toBeNull()

    // The result replaces the recorded response in the tab.
    expect(await screen.findByText(/second/)).toBeInTheDocument()

    // Saved to the original endpoint's History, as if sent from it; the History list was read again.
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toMatchObject({ method: 'GET', url: `${url}&extra=1`, request_headers: { 'X-Trace': 'abc' }, response_status_code: 200 })
    expect(saved[0].auth_login_name).toBeUndefined()
    await waitFor(() => expect(historyGets).toBeGreaterThan(1))

    // Nothing is saved to the endpoint: its draft and save status are as before, and the tab keeps its own.
    expect(useUIStore.getState().requestDrafts[ep1.id]).toEqual(endpointDraft)
    expect(useUIStore.getState().saveStatus[ep1.id]).not.toBe('unsaved')
    expect(useUIStore.getState().saveStatus[tabId]).toBeUndefined()
    expect(useUIStore.getState().requestDrafts[tabId].url).toBe(`${url}&extra=1`)
  }, 30_000)

  it('tells the truth in the strip after the Send, and keeps the recording as the What changed baseline', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    expect(await screen.findByTitle(/^Recorded /)).toBeInTheDocument()
    expect(screen.queryByTitle(/^Sent again/)).not.toBeInTheDocument()
    act(() => useUIStore.getState().setDraftUrl(tabId, `${url}&extra=1`))

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(await screen.findByTitle(/^Sent again at \d{1,2}:\d{2} as recorded · saved to History$/)).toBeInTheDocument()
    // The chip still counts the edit against the recording, which a Send never moves.
    expect(screen.getByRole('button', { name: '1 change from the recording. Revert all' }).getAttribute('title')).toContain('Parameter extra: added with the value 1')
    // The row the Send pruned is gone from History, but the tab still shows its request.
    await waitFor(() => expect(historyGets).toBeGreaterThan(1))
    expect(screen.queryByText(/no longer available/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Request URL')).toHaveValue(`${url}&extra=1`)
    // Copy as cURL now uses the request just sent.
    expect(useExecutionStore.getState().tabs[tabId]?.lastExecutedRequest?.url).toBe(`${url}&extra=1`)
  })

  it('sends on Ctrl+Enter too', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)

    await user.click(await screen.findByLabelText('Request URL'))
    await user.keyboard('{Control>}{Enter}{/Control}')

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    await waitFor(() => expect(saved).toHaveLength(1))
  })

  it('stops a Send that still holds a masked value, names it, and sends and saves nothing', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...sendRow, request_headers: { Authorization: '[redacted]', 'X-Trace': 'abc' } }]
    await renderAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const note = await screen.findByRole('alert')
    expect(note).toHaveTextContent('Authorization')
    expect(note).toHaveTextContent('[redacted]')
    expect(targetCalls).toHaveLength(0)
    expect(saved).toHaveLength(0)
    expect(screen.queryByTitle(/^Sent again/)).not.toBeInTheDocument()
  })

  it('shows an error result in the tab and still saves the attempt to History', async () => {
    const user = userEvent.setup()
    respond = () => HttpResponse.error()
    await renderAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(useExecutionStore.getState().tabs[tabId]?.status).toBe('error'))
    expect(await screen.findByTitle(/no response · saved to History$/)).toBeInTheDocument()
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].response_status_code).toBe(0)
  })

  it('shows Stop and a Sending chip while the request is in flight', async () => {
    const user = userEvent.setup()
    respond = () => new Promise<Response>(() => {})
    await renderAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(await screen.findByRole('button', { name: 'Stop request' })).toBeInTheDocument()
    expect(screen.getByTitle('Sending again…')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stop request' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop request' })).not.toBeInTheDocument())
    expect(saved).toHaveLength(0)
    expect(screen.queryByTitle(/^Sent again|^Sending again/)).not.toBeInTheDocument()
  })

  it('shows no project default headers and no token form while it sends as recorded, and no Base URL chip', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    act(() => useUIStore.getState().setDraftUrl(tabId, '/v1/users'))
    expect(screen.queryByLabelText('No base URL set')).not.toBeInTheDocument()

    await user.click((await screen.findAllByRole('tab', { name: /^Headers/ }))[0])
    expect(await screen.findByDisplayValue('X-Trace')).toBeInTheDocument()
    expect(screen.queryByText('X-Project-Default')).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('X-Project-Default')).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('tab', { name: /^Auth/ })[0])
    // The Auth tab is a real control (never disabled): the recording held no credential, so it adds none.
    expect(within(screen.getByRole('radiogroup', { name: 'Send with' })).getByRole('radio', { name: 'No auth' })).toBeChecked()
    expect(screen.queryByRole('button', { name: 'Bearer Token' })).not.toBeInTheDocument()
  })

  it('masks a value typed over a recorded [redacted] one, even for names the current login would not mask', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...sendRow, url: `${url}&api_key=[redacted]`, request_headers: { 'X-Client': '[redacted]', 'X-Trace': 'abc' } }]
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText(/page=2&api_key=/))
    await user.click(screen.getByRole('button', { name: /Open in new tab/ }))
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))
    await screen.findByRole('button', { name: 'Send request' })
    const trace = useUIStore.getState().requestDrafts[tabId].headers.find((h) => h.key === 'X-Trace')!
    act(() => {
      useUIStore.getState().setHeadersBulk(tabId, [{ id: 'c1', key: 'X-Client', value: 'REAL-HEADER-KEY', enabled: true }, trace])
      useUIStore.getState().setDraftUrl(tabId, `${url}&api_key=REAL-QUERY-KEY`)
    })

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toContain('api_key=REAL-QUERY-KEY')
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].url).toContain('api_key=[redacted]')
    expect(saved[0].request_headers).toMatchObject({ 'X-Client': '[redacted]', 'X-Trace': 'abc' })
    expect(JSON.stringify(saved[0])).not.toContain('REAL-')
  })

  it('masks a body field typed over a recorded [redacted] one in Form, whatever its name and length', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...sendRow, method: 'POST', request_body: '{"card_pin":"[redacted]","name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
    await renderAndOpen(user)
    await waitFor(() => expect(useUIStore.getState().formRows[tabId]?.some((r) => r.key === 'card_pin')).toBe(true))
    const pin = useUIStore.getState().formRows[tabId].find((r) => r.key === 'card_pin')!
    act(() => useUIStore.getState().updateFormRow(tabId, pin.id, { value: '4821' }))

    await user.click((await screen.findAllByRole('tab', { name: /^Body/ }))[0])
    expect(await screen.findByText('Changed from the recording; the old value is hidden')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('4821')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(saved).toHaveLength(1))
    expect(JSON.parse(saved[0].request_body as string)).toEqual({ card_pin: '[redacted]', name: 'Alice' })
    expect(JSON.stringify(saved[0])).not.toContain('4821')
  })

  it('keeps a retyped body field masked in an Example saved after Send, and where the response echoes it', async () => {
    const user = userEvent.setup()
    let example: Record<string, unknown> | null = null
    server.use(http.post('http://localhost:8000/api/endpoints/:endpointId/examples', async ({ request }) => {
      example = (await request.json()) as Record<string, unknown>
      return HttpResponse.json({ data: { id: 'ex-1', endpoint_id: ep1.id, ...example } }, { status: 201 })
    }))
    respond = () => HttpResponse.json({ pin: '4821', count: 48210 })
    historyRows = [{ ...sendRow, method: 'POST', request_body: '{"card_pin":"[redacted]","name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
    await renderAndOpen(user)
    await waitFor(() => expect(useUIStore.getState().formRows[tabId]?.some((r) => r.key === 'card_pin')).toBe(true))
    const pin = useUIStore.getState().formRows[tabId].find((r) => r.key === 'card_pin')!
    act(() => useUIStore.getState().updateFormRow(tabId, pin.id, { value: '4821' }))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(JSON.parse(saved[0].response_body as string)).toEqual({ pin: '[redacted]', count: 48210 })

    await user.click(await screen.findByRole('button', { name: 'Save as example' }))
    await user.type(await screen.findByLabelText('Example name'), 'Retyped')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(example).not.toBeNull())
    const stored = example as unknown as Record<string, unknown>
    expect(stored.request_body).toEqual({ card_pin: '[redacted]', name: 'Alice' })
    expect(stored.response_body).toEqual({ pin: '[redacted]', count: 48210 })
    expect(JSON.stringify(stored)).not.toMatch(/"4821"/)
  })

  it('masks a long retyped body value wherever the response echoes it in the History row', async () => {
    const user = userEvent.setup()
    respond = () => HttpResponse.json({ received: 'you sent sk_live_abc123 as the code' })
    historyRows = [{ ...sendRow, method: 'POST', request_body: '{"code":"[redacted]"}', request_headers: { 'Content-Type': 'application/json' } }]
    await renderAndOpen(user)
    await waitFor(() => expect(useUIStore.getState().formRows[tabId]?.some((r) => r.key === 'code')).toBe(true))
    const code = useUIStore.getState().formRows[tabId].find((r) => r.key === 'code')!
    act(() => useUIStore.getState().updateFormRow(tabId, code.id, { value: 'sk_live_abc123' }))

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(saved).toHaveLength(1))
    expect(JSON.parse(saved[0].response_body as string)).toEqual({ received: 'you sent [redacted] as the code' })
    expect(JSON.stringify(saved[0])).not.toContain('sk_live_abc123')
  })

  it('masks a body field typed over a recorded [redacted] one in a Raw list body, and What changed prints neither body', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...sendRow, method: 'POST', request_body: '[{"card_pin":"[redacted]"}]', request_headers: { 'Content-Type': 'application/json' } }]
    await renderAndOpen(user)
    await waitFor(() => expect(useUIStore.getState().bodyModes[tabId]).toBe('raw'))
    act(() => useUIStore.getState().setDraftBody(tabId, '[{"card_pin":"4821"}]'))

    const chip = await screen.findByRole('button', { name: '1 change from the recording. Revert all' })
    expect(chip.getAttribute('title')).toContain('Body: changed (the value is not shown)')
    expect(chip.getAttribute('title')).not.toContain('4821')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(saved).toHaveLength(1))
    expect(JSON.parse(saved[0].request_body as string)).toEqual([{ card_pin: '[redacted]' }])
  })

  it('does not say it saved to History when the save failed', async () => {
    const user = userEvent.setup()
    server.use(http.post(historyUrl, () => HttpResponse.json({ message: 'The url must not be greater than 2048 characters.' }, { status: 422 })))
    await renderAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(await screen.findByTitle(/^Sent again at \d{1,2}:\d{2} as recorded · could not be saved to History$/)).toBeInTheDocument()
    expect(screen.queryByTitle(/· saved to History/)).not.toBeInTheDocument()
  })

  it('does not blame an earlier Send for a later one refused before it went out', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByTitle(/^Sent again at \d{1,2}:\d{2} as recorded · saved to History$/)).toBeInTheDocument()

    act(() => useUIStore.getState().setDraftUrl(tabId, '/v1/users'))
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(useExecutionStore.getState().tabs[tabId]?.status).toBe('error'))
    expect(screen.getByTitle(/^Sent again at \d{1,2}:\d{2} as recorded · saved to History$/)).toBeInTheDocument()
    expect(screen.queryByTitle(/no response/)).not.toBeInTheDocument()
    expect(targetCalls).toHaveLength(1)
  })

  describe('production guard', () => {
    // Each environment's host comes from its own `origin` variable, as a project Base URL of `{{origin}}` resolves it.
    const baseUrlProject = { ...mockProjects[0], base_url: '{{origin}}' }

    beforeEach(() => {
      historyRows = [{ ...sendRow, method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
      server.use(
        http.get(`${API}/projects`, () => HttpResponse.json({ data: [baseUrlProject, ...mockProjects.slice(1)] })),
        http.get(`${API}/projects/${projectId}/environments`, () =>
          HttpResponse.json({ data: [
            { id: 'env-prod', project_id: projectId, name: 'Production', is_active: false, created_at: '', updated_at: '' },
            { id: 'env-stg', project_id: projectId, name: 'Staging', is_active: false, created_at: '', updated_at: '' },
          ] }),
        ),
        http.get(`${API}/environments/env-prod/variables`, () =>
          HttpResponse.json({ data: [{ id: 'v0', environment_id: 'env-prod', key: 'origin', value: 'https://api.example.com', is_secret: false, created_at: '', updated_at: '' }] }),
        ),
        http.get(`${API}/environments/env-stg/variables`, () =>
          HttpResponse.json({ data: [{ id: 'v1', environment_id: 'env-stg', key: 'origin', value: 'https://staging.example.com', is_secret: false, created_at: '', updated_at: '' }] }),
        ),
      )
    })

    it('names the address and the environment that owns its host before Send, and asks before a write to production', async () => {
      const user = userEvent.setup()
      await renderAndOpen(user)

      expect(await screen.findByTitle('Send goes to the Production environment')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Send request' }))
      const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
      expect(dialog).toHaveTextContent('This POST request can change real data there.')
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      expect(targetCalls).toHaveLength(0)
      expect(saved).toHaveLength(0)

      await user.click(screen.getByRole('button', { name: 'Send request' }))
      await user.click(await screen.findByRole('button', { name: 'Send to production' }))
      await waitFor(() => expect(targetCalls).toHaveLength(1))
    })

    it('judges the address Send will use, not the selected environment: a non-production address sends straight away', async () => {
      const user = userEvent.setup()
      // The selected environment is Production, but the edited address belongs to Staging's host.
      useUIStore.setState({ activeEnvironmentId: 'env-prod' })
      await renderAndOpen(user)
      const staging = 'https://staging.example.com/v1/users'
      server.use(http.all('https://staging.example.com/*', ({ request }) => {
        targetCalls.push({ url: request.url, headers: request.headers })
        return respond()
      }))
      act(() => useUIStore.getState().setDraftUrl(tabId, staging))

      expect(await screen.findByTitle('Send goes to the Staging environment')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Send request' }))

      await waitFor(() => expect(targetCalls).toHaveLength(1))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('asks when the host is shared with a production environment, even while another one is selected', async () => {
      const user = userEvent.setup()
      server.use(
        http.get(`${API}/projects/${projectId}/environments`, () =>
          HttpResponse.json({ data: [
            { id: 'env-prod', project_id: projectId, name: 'Production', is_active: false, created_at: '', updated_at: '' },
            { id: 'env-box', project_id: projectId, name: 'Sandbox', is_active: false, created_at: '', updated_at: '' },
            { id: 'env-stg', project_id: projectId, name: 'Staging', is_active: false, created_at: '', updated_at: '' },
          ] }),
        ),
        http.get(`${API}/environments/env-box/variables`, () =>
          HttpResponse.json({ data: [{ id: 'v2', environment_id: 'env-box', key: 'origin', value: 'https://api.example.com', is_secret: false, created_at: '', updated_at: '' }] }),
        ),
      )
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user)
      await screen.findByRole('button', { name: 'Send request' })

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      // Two environments own the host and neither is selected: the guard asks (the label naming none is covered in
      // WorkspacePage.historySettings.test.tsx).
      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toBeInTheDocument()
      expect(targetCalls).toHaveLength(0)
    })

    it('asks while a production environment’s address is still loading, even with another one selected', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/environments/env-prod/variables`, () => new Promise<Response>(() => {})))
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user)

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
      expect(dialog).toHaveTextContent('This request might go to “Production”')
      expect(screen.queryByTitle(/^Send goes to the .* environment$/)).not.toBeInTheDocument()
      expect(targetCalls).toHaveLength(0)
    })

    it('asks when a production environment’s address failed to load', async () => {
      const user = userEvent.setup()
      let prodLoads = 0
      server.use(http.get(`${API}/environments/env-prod/variables`, () => {
        prodLoads += 1
        return HttpResponse.json({ message: 'Server error' }, { status: 500 })
      }))
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user)
      await waitFor(() => expect(prodLoads).toBeGreaterThan(0))
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)) })

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toHaveTextContent('might go to “Production”')
      expect(targetCalls).toHaveLength(0)
    })

    it('finds the environment by host name, whatever the scheme or port', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user)
      act(() => useUIStore.getState().setDraftUrl(tabId, 'http://api.example.com:8443/v1/users'))

      expect(await screen.findByTitle('Send goes to the Production environment')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toHaveTextContent('“Production” looks like production.')
    })
  })

  describe('production guard without a Base URL', () => {
    it('falls back to the selected environment when no environment owns the address', async () => {
      const user = userEvent.setup()
      historyRows = [{ ...sendRow, method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
      server.use(
        http.get(`${API}/projects/${projectId}/environments`, () =>
          HttpResponse.json({ data: [
            { id: 'env-prod', project_id: projectId, name: 'Production', is_active: false, created_at: '', updated_at: '' },
            { id: 'env-stg', project_id: projectId, name: 'Staging', is_active: false, created_at: '', updated_at: '' },
          ] }),
        ),
      )
      useUIStore.setState({ activeEnvironmentId: 'env-prod' })
      await renderAndOpen(user)

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toBeInTheDocument()
      expect(targetCalls).toHaveLength(0)
    })
  })

  describe('what differs from the recording', () => {
    const revertAllChip = () => screen.queryByRole('button', { name: /from the recording\. Revert all/ })

    it('marks nothing while the request is as recorded, even with a body in Form', async () => {
      const user = userEvent.setup()
      historyRows = [{ ...sendRow, method: 'POST', request_body: '{"name":"Alice","age":3}', request_headers: { 'Content-Type': 'application/json' } }]
      await renderAndOpen(user)
      await user.click((await screen.findAllByRole('tab', { name: /^Body/ }))[0])
      await screen.findByDisplayValue('name')

      expect(revertAllChip()).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Revert row/ })).not.toBeInTheDocument()
    })

    it('marks a removed header as a ghost row with an always-visible restore, and an added parameter by its edge', async () => {
      const user = userEvent.setup()
      await renderAndOpen(user)
      const trace = useUIStore.getState().requestDrafts[tabId].headers.find((h) => h.key === 'X-Trace')!
      act(() => {
        useUIStore.getState().setDraftUrl(tabId, `${url}&extra=1`)
        useUIStore.getState().removeHeader(tabId, trace.id)
      })

      const chip = await screen.findByRole('button', { name: '2 changes from the recording. Revert all' })
      expect(chip.getAttribute('title')).toContain('Parameter extra: added with the value 1')
      expect(chip.getAttribute('title')).toContain('Header X-Trace: removed (was abc)')
      // No list of sentences on the page.
      expect(screen.queryByText('Header X-Trace: removed (was abc)')).not.toBeInTheDocument()
      expect(screen.queryByRole('list', { name: 'What changed' })).not.toBeInTheDocument()

      await user.click((await screen.findAllByRole('tab', { name: /^Headers/ }))[0])
      const restore = await screen.findByRole('button', { name: 'Restore X-Trace' })
      expect(restore.closest('div')).toHaveTextContent('X-Trace')
      await user.click(restore)
      expect(useUIStore.getState().requestDrafts[tabId].headers.find((h) => h.key === 'X-Trace')?.value).toBe('abc')
      expect(screen.queryByRole('button', { name: 'Restore X-Trace' })).not.toBeInTheDocument()
      // The control went with the ghost row: focus is on a neighbour that stays (here the Add Header button), not the page.
      expect(document.activeElement).not.toBe(document.body)
      expect(screen.getByRole('button', { name: 'Add Header' })).toHaveFocus()

      await user.click(screen.getByRole('button', { name: '1 change from the recording. Revert all' }))
      expect(useUIStore.getState().requestDrafts[tabId].url).toBe(url)
      // The chip went with the last change: focus is on the address field, not lost.
      await waitFor(() => expect(screen.getByLabelText('Request URL')).toHaveFocus())
      expect(revertAllChip()).not.toBeInTheDocument()
    })

    it('marks a hidden value with a lock, never prints it, and the revert brings the placeholder back', async () => {
      const user = userEvent.setup()
      historyRows = [{ ...sendRow, request_headers: { Authorization: '[redacted]', 'X-Trace': 'abc' } }]
      await renderAndOpen(user)
      const trace = useUIStore.getState().requestDrafts[tabId].headers.find((h) => h.key === 'X-Trace')!
      act(() => useUIStore.getState().setHeadersBulk(tabId, [
        { id: 'a1', key: 'Authorization', value: 'Bearer SECRET-TOKEN-123', enabled: true },
        trace,
      ]))

      await user.click((await screen.findAllByRole('tab', { name: /^Headers/ }))[0])
      expect(await screen.findByText('Changed from the recording; the old value is hidden')).toBeInTheDocument()
      expect(document.body.textContent).not.toContain('SECRET-TOKEN-123')
      for (const el of document.querySelectorAll('[title]')) expect(el.getAttribute('title')).not.toContain('SECRET-TOKEN-123')

      await user.click(screen.getByRole('button', { name: 'Revert header Authorization' }))
      expect(useUIStore.getState().requestDrafts[tabId].headers.find((h) => h.key === 'Authorization')?.value).toBe('[redacted]')
      // Focus stays in the row it was in instead of falling to the page.
      await waitFor(() => expect(document.activeElement).not.toBe(document.body))

      act(() => useUIStore.getState().setHeadersBulk(tabId, [trace]))
      const ghost = await screen.findByRole('button', { name: 'Restore Authorization' })
      expect(ghost.closest('div')).toHaveTextContent('hidden')
    })

    it('does not mark a header row that has no name yet, as Send ignores it', async () => {
      const user = userEvent.setup()
      historyRows = [{ ...sendRow, request_headers: { 'X-Trace': 'abc' } }]
      await renderAndOpen(user)
      const trace = useUIStore.getState().requestDrafts[tabId].headers.find((h) => h.key === 'X-Trace')!
      act(() => useUIStore.getState().setHeadersBulk(tabId, [trace, { id: 'blank', key: '', value: '', enabled: true }]))

      expect(revertAllChip()).not.toBeInTheDocument()
    })
  })
})

// ── "My recent sends": the sidebar list and Load into Run ──────────────────────

describe('WorkspacePage — My recent sends', () => {
  const projectId = mockProjects[0].id
  const ep1 = mockEndpoints[0] // GET /users

  const historyRow = {
    id: '01HISTORY0000000000000009',
    endpoint_id: ep1.id,
    kind: 'request',
    method: 'GET',
    url: 'https://api.example.com/v1/users?page=3',
    request_headers: { 'X-Trace': 'xyz' },
    request_body: null,
    response_status_code: 200,
    response_headers: {},
    response_body: '{}',
    duration_ms: 12,
    created_at: '2026-09-25T10:00:00Z',
  }

  function seed(entryId: string) {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [],
      activeTabId: null,
      isCreatingProject: false,
      recentSends: [{
        id: entryId, endpointId: ep1.id, projectId, method: 'GET', name: 'List users',
        url: 'https://api.example.com/v1/users?page=3', status: 200, sentAt: new Date().toISOString(), environmentName: null,
      }],
    })
    server.use(
      http.get('http://localhost:8000/api/endpoints/:endpointId/history', () => HttpResponse.json({ data: [historyRow] })),
    )
  }

  it('lists the sends of the selected project in the sidebar and loads the clicked one into Run', async () => {
    const user = userEvent.setup()
    seed(historyRow.id)
    renderWithProviders(<WorkspacePage />)

    await user.click(await screen.findByRole('button', { name: 'Load into Run: GET List users' }))

    await waitFor(() => expect(useUIStore.getState().requestDrafts[ep1.id]?.url).toBe('/users?page=3'))
    expect(useUIStore.getState().activeTabId).toBe(ep1.id)
    expect(useUIStore.getState().requestDrafts[ep1.id].headers.map((h) => [h.key, h.value])).toEqual([['X-Trace', 'xyz']])
    expect(useUIStore.getState().pendingSendLoad).toBeNull()
  })

  it('says so when the send is no longer in the endpoint History, instead of doing nothing', async () => {
    const user = userEvent.setup()
    const warn = vi.spyOn(toast, 'warning').mockImplementation(() => 'id')
    seed('01HISTORYPRUNED00000000000')
    renderWithProviders(<WorkspacePage />)

    await user.click(await screen.findByRole('button', { name: 'Load into Run: GET List users' }))

    await waitFor(() => expect(warn).toHaveBeenCalledWith('That send is no longer in History.'))
    expect(useUIStore.getState().activeTabId).toBe(ep1.id)
    expect(useUIStore.getState().pendingSendLoad).toBeNull()
    warn.mockRestore()
  })

  it("lists only the selected project's sends, all of them, and collapses", async () => {
    const user = userEvent.setup()
    seed(historyRow.id)
    const sendOf = (n: number, project: string) => ({
      id: `01SEND${project}${n}`, endpointId: ep1.id, projectId: project, method: 'GET' as const, name: `${project} send ${n}`,
      url: 'https://api.example.com/v1/users', status: 200, sentAt: new Date().toISOString(), environmentName: null,
    })
    useUIStore.setState({
      recentSends: [...Array.from({ length: 8 }, (_, i) => sendOf(i + 1, projectId)), sendOf(1, 'other-project')],
    })
    renderWithProviders(<WorkspacePage />)

    const region = await screen.findByRole('region', { name: 'My recent sends' })
    expect(within(region).getAllByRole('button', { name: /^Load into Run/ })).toHaveLength(8)
    expect(within(region).queryByText('other-project send 1')).not.toBeInTheDocument()

    await user.click(within(region).getByRole('button', { name: /My recent sends/ }))
    expect(within(region).queryAllByRole('button', { name: /^Load into Run/ })).toHaveLength(0)
  })

  it('shows no list when every send belongs to another project', async () => {
    seed(historyRow.id)
    useUIStore.setState({ recentSends: [{ ...useUIStore.getState().recentSends[0], projectId: 'other-project' }] })
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' }).catch(() => undefined)

    expect(screen.queryByRole('region', { name: 'My recent sends' })).not.toBeInTheDocument()
  })

  it('keeps My recent sends outside the scrolling area of the sidebar', async () => {
    seed(historyRow.id)
    renderWithProviders(<WorkspacePage />)

    const region = await screen.findByRole('region', { name: 'My recent sends' })
    const scroll = screen.getByTestId('sidebar-scroll')

    expect(scroll).not.toContainElement(region)
  })

  it('offers a retry when the endpoint History cannot be read and clears the pending load', async () => {
    const user = userEvent.setup()
    const warn = vi.spyOn(toast, 'warning').mockImplementation(() => 'id')
    seed(historyRow.id)
    server.use(
      http.get('http://localhost:8000/api/endpoints/:endpointId/history', () => HttpResponse.json({ message: 'nope' }, { status: 500 })),
    )
    renderWithProviders(<WorkspacePage />)

    await user.click(await screen.findByRole('button', { name: 'Load into Run: GET List users' }))

    await waitFor(() => expect(warn).toHaveBeenCalledWith('History unavailable', expect.objectContaining({ action: expect.objectContaining({ label: 'Retry' }) })), { timeout: 8000 })
    expect(useUIStore.getState().pendingSendLoad).toBeNull()
    warn.mockRestore()
  })

  it('says the endpoint no longer exists when its tab closes itself, and clears the pending load', async () => {
    const user = userEvent.setup()
    const warn = vi.spyOn(toast, 'warning').mockImplementation(() => 'id')
    seed(historyRow.id)
    useUIStore.setState({ recentSends: [{ ...useUIStore.getState().recentSends[0], endpointId: 'missing-endpoint' }] })
    renderWithProviders(<WorkspacePage />)

    await user.click(await screen.findByRole('button', { name: 'Load into Run: GET List users' }))

    await waitFor(() => expect(warn).toHaveBeenCalledWith('That endpoint no longer exists.'), { timeout: 8000 })
    expect(useUIStore.getState().pendingSendLoad).toBeNull()
    warn.mockRestore()
  })
})
