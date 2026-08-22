import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects, mockScenarioSuites } from '@/test/handlers'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { scenarioSuitesQueryKey } from '@/features/scenarios/queries/useScenarioSuiteList'
import { TabBar } from './TabBar'

const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0] // GET /users, auth_type: 'bearer'
const ep2 = mockEndpoints[1] // POST /users, auth_type: 'none'

function tab(endpoint: typeof ep1) {
  return { type: 'endpoint' as const, id: endpoint.id, endpointId: endpoint.id, projectId }
}

function renderTabBar() {
  return renderWithProviders(<TabBar />)
}

/**
 * Renders the TabBar with openTabs already set, then seeds the TanStack QueryClient
 * cache with the mock endpoint list and forces a re-render so the tabs show
 * real method badges and paths instead of the "Loading…" fallback.
 */
function renderTabBarWithCache(tabs = [tab(ep1), tab(ep2)], activeTabId = ep1.id) {
  useUIStore.setState({ openTabs: tabs, activeTabId })
  const rendered = renderWithProviders(<TabBar />)
  rendered.queryClient.setQueryData(endpointListQueryKey(projectId), mockEndpoints)
  rendered.rerender(<TabBar />)
  return rendered
}

describe('TabBar', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null, requestDrafts: {} })
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Empty state ────────────────────────────────────────────────────────────

  it('renders nothing when there are no open tabs', () => {
    const { container } = renderTabBar()
    expect(container.firstChild).toBeNull()
  })

  // ── Structure ──────────────────────────────────────────────────────────────

  it('renders a tab for each open endpoint', () => {
    useUIStore.setState({
      openTabs: [tab(ep1), tab(ep2)],
      activeTabId: ep1.id,
    })
    renderTabBar()
    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(2)
  })

  it('marks the active tab with aria-selected="true" and inactive tabs with "false"', () => {
    useUIStore.setState({
      openTabs: [tab(ep1), tab(ep2)],
      activeTabId: ep1.id,
    })
    renderTabBar()
    const tabs = screen.getAllByRole('tab')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false')
  })

  // ── Content rendering from cache ───────────────────────────────────────────

  it('shows "Loading…" for a tab whose endpoint is not yet in cache', () => {
    useUIStore.setState({
      openTabs: [{ type: 'endpoint' as const, id: 'unknown-id', endpointId: 'unknown-id', projectId }],
      activeTabId: 'unknown-id',
    })
    renderTabBar()
    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it('renders method badge and path from the TanStack cache when data is available', () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    // ep1 is GET /users — both should appear in the tab
    expect(screen.getByText('GET')).toBeInTheDocument()
    expect(screen.getByText('/users')).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('renders the correct method for each tab when multiple tabs are open', () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    expect(screen.getByText('GET')).toBeInTheDocument()
    expect(screen.getByText('POST')).toBeInTheDocument()
  })

  // ── Interaction ────────────────────────────────────────────────────────────

  it('activates a tab when clicked', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      openTabs: [tab(ep1), tab(ep2)],
      activeTabId: ep1.id,
    })
    renderTabBar()
    const tabs = screen.getAllByRole('tab')
    // Click the second tab
    await user.click(tabs[1])
    expect(useUIStore.getState().activeTabId).toBe(ep2.id)
  })

  it('closes a tab when the × button is clicked', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    // Both endpoints have path '/users' so both close buttons are "Close /users"
    const closeButtons = screen.getAllByRole('button', { name: 'Close /users' })
    await user.click(closeButtons[0])
    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(useUIStore.getState().openTabs[0].id).toBe(ep2.id)
  })

  it('gives the tab close button a 24×24 hit area even though its icon stays 10px (WCAG 2.2 target size)', () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.getByRole('button', { name: 'Close /users' })).toHaveClass('w-6', 'h-6')
  })

  it('gives the tab a focus-visible ring (WCAG 2.4.7 — no app-defined focus style otherwise)', () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.getAllByRole('tab')[0]).toHaveClass('focus-visible:ring-2', 'focus-visible:ring-ring')
  })

  it('activates the adjacent tab when the active tab is closed', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const closeButtons = screen.getAllByRole('button', { name: 'Close /users' })
    await user.click(closeButtons[0])
    // ep2 should now be active (right neighbour of closed ep1)
    expect(useUIStore.getState().activeTabId).toBe(ep2.id)
  })

  it('sets activeTabId to null when the last tab is closed', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1)], ep1.id)
    await user.click(screen.getByRole('button', { name: 'Close /users' }))
    expect(useUIStore.getState().activeTabId).toBeNull()
    expect(useUIStore.getState().openTabs).toHaveLength(0)
  })

  // ── Dirty dot ──────────────────────────────────────────────────────────────

  it('shows no dirty dot when the draft URL and method match the endpoint', () => {
    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: { method: ep1.method, url: ep1.path, headers: [], body: '' },
      },
    })
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.queryByRole('button', { name: /unsaved endpoint changes/i })).not.toBeInTheDocument()
  })

  it('shows a dirty dot button when the draft URL differs from the endpoint path', () => {
    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: { method: ep1.method, url: '/changed', headers: [], body: '' },
      },
    })
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.getByRole('button', { name: /unsaved endpoint changes/i })).toBeInTheDocument()
  })

  it('shows no dirty dot when no request draft has been initialised for the tab', () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.queryByRole('button', { name: /unsaved endpoint changes/i })).not.toBeInTheDocument()
  })

  it('fires a PATCH to the endpoint when the dirty dot button is clicked', async () => {
    const user = userEvent.setup()
    let patchCalled = false
    server.use(
      http.patch(`http://localhost:8000/api/endpoints/${ep1.id}`, () => {
        patchCalled = true
        return HttpResponse.json({ data: { ...ep1, path: '/changed' } })
      }),
    )
    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: { method: ep1.method, url: '/changed', headers: [], body: '' },
      },
    })
    renderTabBarWithCache([tab(ep1)], ep1.id)
    const dotButton = screen.getByRole('button', { name: /unsaved endpoint changes/i })
    await user.click(dotButton)
    await waitFor(() => expect(patchCalled).toBe(true))
  })

  // ── Execution status dot labels ────────────────────────────────────────────
  // Regression guard: each status dot must carry a title/aria-label so it isn't
  // an unlabeled color-only affordance (Phase 5.9 Track E).

  it('labels the in-flight status dot', () => {
    useExecutionStore.setState({ tabs: { [ep1.id]: { status: 'loading', response: null, error: null, lastExecutedRequest: null } } })
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.getByLabelText('Request in flight')).toBeInTheDocument()
  })

  it('labels the error status dot', () => {
    useExecutionStore.setState({ tabs: { [ep1.id]: { status: 'error', response: null, error: 'Network error', lastExecutedRequest: null } } })
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.getByLabelText('Request failed')).toBeInTheDocument()
  })

  it('labels the response status dot with the response status code', () => {
    useExecutionStore.setState({
      tabs: {
        [ep1.id]: {
          status: 'success',
          response: { status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 10 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.getByLabelText('Last response status 200')).toBeInTheDocument()
  })

  it('renders no status dot when the tab has never been executed', () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.queryByLabelText(/Request in flight|Request failed|Last response status/)).not.toBeInTheDocument()
  })

  // ── Overflow fade affordance (Phase 6 Platform Audit Finding P5) ───────────
  // jsdom reports scrollWidth/clientWidth as 0 by default, so geometry is
  // stubbed directly on the scroll container to simulate real overflow.

  function mockScrollGeometry(el: HTMLElement, { scrollLeft = 0, clientWidth = 400, scrollWidth = 400 } = {}) {
    Object.defineProperty(el, 'scrollLeft', { value: scrollLeft, configurable: true })
    Object.defineProperty(el, 'clientWidth', { value: clientWidth, configurable: true })
    Object.defineProperty(el, 'scrollWidth', { value: scrollWidth, configurable: true })
  }

  it('shows no fade when tabs fit within the visible width', () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 400 })
    fireEvent.scroll(tablist)

    expect(screen.queryByTestId('tab-bar-fade-left')).not.toBeInTheDocument()
    expect(screen.queryByTestId('tab-bar-fade-right')).not.toBeInTheDocument()
  })

  it('shows a right fade when tabs overflow and are scrolled to the start', () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    expect(screen.queryByTestId('tab-bar-fade-left')).not.toBeInTheDocument()
    expect(screen.getByTestId('tab-bar-fade-right')).toBeInTheDocument()
  })

  it('shows both fades when scrolled to the middle of overflowing content', () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 150, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    expect(screen.getByTestId('tab-bar-fade-left')).toBeInTheDocument()
    expect(screen.getByTestId('tab-bar-fade-right')).toBeInTheDocument()
  })

  it('shows only a left fade when scrolled all the way to the end', () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 300, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    expect(screen.getByTestId('tab-bar-fade-left')).toBeInTheDocument()
    expect(screen.queryByTestId('tab-bar-fade-right')).not.toBeInTheDocument()
  })

  // ── Tab overflow menu (2026-08-20 UX audit P1-3) ───────────────────────────

  it('shows no overflow menu when tabs fit within the visible width', () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 400 })
    fireEvent.scroll(tablist)

    expect(screen.queryByLabelText(/open tabs — show all/i)).not.toBeInTheDocument()
  })

  it('shows an overflow menu button with the open-tab count once tabs overflow', () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    expect(screen.getByLabelText('2 open tabs — show all')).toBeInTheDocument()
  })

  it('lists every open tab in the overflow menu and activates one on click', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('2 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    expect(within(menu).getAllByText(mockProjects[0].name)).toHaveLength(2)
    expect(within(menu).getAllByText('/users')).toHaveLength(2)

    await user.click(within(menu).getByText('POST'))
    expect(useUIStore.getState().activeTabId).toBe(ep2.id)
  })

  it('filters the overflow menu list as the user types', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('2 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    await user.type(within(menu).getByPlaceholderText('Filter open tabs…'), 'nonexistent-xyz')
    expect(within(menu).getByText('No matching tabs')).toBeInTheDocument()
  })

  it('closes every other tab when "Close others" is clicked in the overflow menu', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('2 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    await user.click(within(menu).getByText('Close others'))
    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(useUIStore.getState().openTabs[0].id).toBe(ep1.id)
  })

  it('closes every tab when "Close all" is clicked in the overflow menu', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('2 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    await user.click(within(menu).getByText('Close all'))
    expect(useUIStore.getState().openTabs).toHaveLength(0)
  })

  // ── Draft preservation on tab close (2026-08-20 UX audit P1-2) ─────────────

  it('preserves the request draft in the store when a tab is closed', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: { method: ep1.method, url: '/changed', headers: [], body: '' },
      },
    })
    renderTabBarWithCache([tab(ep1)], ep1.id)
    await user.click(screen.getByRole('button', { name: 'Close /users' }))
    expect(useUIStore.getState().requestDrafts[ep1.id]).toEqual({
      method: ep1.method,
      url: '/changed',
      headers: [],
      body: '',
    })
  })

  // ── Scenario (Workflow) tabs (Workflow-as-a-Tab, P2-7) ─────────────────────

  const suite = mockScenarioSuites[0]
  function scenarioTab(id: string) {
    return { type: 'scenario' as const, id, endpointId: '', projectId }
  }

  it('renders a Workflow tab with the suite\'s name once cached', () => {
    useUIStore.setState({ openTabs: [scenarioTab(suite.id)], activeTabId: suite.id })
    const rendered = renderTabBar()
    rendered.queryClient.setQueryData(scenarioSuitesQueryKey(projectId), [suite])
    rendered.rerender(<TabBar />)

    expect(screen.getByText(suite.name)).toBeInTheDocument()
    expect(screen.getByRole('tab')).toHaveAttribute('aria-selected', 'true')
  })

  it('renders "Untitled Workflow" (italic) for an unsaved Workflow tab with no matching suite', () => {
    useUIStore.setState({ openTabs: [scenarioTab('temp-uuid-not-yet-saved')], activeTabId: 'temp-uuid-not-yet-saved' })
    const rendered = renderTabBar()
    rendered.queryClient.setQueryData(scenarioSuitesQueryKey(projectId), [])
    rendered.rerender(<TabBar />)

    const label = screen.getByText('Untitled Workflow')
    expect(label).toBeInTheDocument()
    expect(label).toHaveClass('italic')
  })

  it('closes a Workflow tab like any other tab', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ openTabs: [scenarioTab(suite.id)], activeTabId: suite.id })
    const rendered = renderTabBar()
    rendered.queryClient.setQueryData(scenarioSuitesQueryKey(projectId), [suite])
    rendered.rerender(<TabBar />)

    await user.click(screen.getByRole('button', { name: `Close ${suite.name}` }))
    expect(useUIStore.getState().openTabs).toHaveLength(0)
  })

  it('finds a Workflow tab in the overflow menu by suite name', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ openTabs: [tab(ep1), scenarioTab(suite.id)], activeTabId: ep1.id })
    const rendered = renderWithProviders(<TabBar />)
    rendered.queryClient.setQueryData(endpointListQueryKey(projectId), mockEndpoints)
    rendered.queryClient.setQueryData(scenarioSuitesQueryKey(projectId), [suite])
    rendered.rerender(<TabBar />)

    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('2 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    expect(within(menu).getByText(suite.name)).toBeInTheDocument()

    await user.type(within(menu).getByPlaceholderText('Filter open tabs…'), suite.name)
    expect(within(menu).getByText(suite.name)).toBeInTheDocument()
    expect(within(menu).queryByText('/users')).not.toBeInTheDocument()
  })
})
