import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, type WorkspaceTab } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockFolders, mockProjects, mockScenarioSuites, mockExamples } from '@/test/handlers'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { defaultForm } from '@/lib/stepDraft'
import { scenarioSuitesQueryKey } from '@/features/scenarios/queries/useScenarioSuiteList'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import { TabBar } from './TabBar'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'

const API = 'http://localhost:8000/api'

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
function renderTabBarWithCache(tabs: WorkspaceTab[] = [tab(ep1), tab(ep2)], activeTabId = ep1.id) {
  useUIStore.setState({ openTabs: tabs, activeTabId })
  const rendered = renderWithProviders(<TabBar />)
  rendered.queryClient.setQueryData(endpointListQueryKey(projectId), mockEndpoints)
  rendered.rerender(<TabBar />)
  return rendered
}

describe('TabBar', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null, requestDrafts: {}, saveStatus: {} })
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

  // ── Project letter on a tab from another project ───────────────────────────

  it('marks a tab from another project with its letter, and clicking it switches the sidebar to that project', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: mockProjects[1].id })
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId: '' }
    const { queryClient, rerender } = renderTabBarWithCache([tab(ep1), scratchpad], 'scratchpad')
    queryClient.setQueryData(projectsQueryKey, mockProjects)
    rerender(<TabBar />)

    const badge = await screen.findByTestId('tab-project-badge')
    expect(badge).toHaveAttribute('title', mockProjects[0].name)
    expect(badge).toHaveTextContent(mockProjects[0].name.charAt(0))
    // Only the Alpha tab carries one: the Scratchpad has no project.
    expect(screen.getAllByTestId('tab-project-badge')).toHaveLength(1)

    await user.click(screen.getByRole('tab', { name: new RegExp(ep1.name || ep1.path) }))
    expect(useUIStore.getState().selectedProjectId).toBe(projectId)
    expect(screen.queryByTestId('tab-project-badge')).not.toBeInTheDocument()
  })

  it('shows no project letter on tabs from the selected project', async () => {
    useUIStore.setState({ selectedProjectId: projectId })
    const { queryClient, rerender } = renderTabBarWithCache()
    queryClient.setQueryData(projectsQueryKey, mockProjects)
    rerender(<TabBar />)
    await screen.findAllByRole('tab')
    expect(screen.queryByTestId('tab-project-badge')).not.toBeInTheDocument()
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

  it("gives a truncated endpoint tab label its full text on hover (UI-07)", () => {
    const named = { ...ep2, name: 'Create a user with a very long descriptive name' }
    useUIStore.setState({ openTabs: [tab(ep1), tab(named)], activeTabId: ep1.id })
    const rendered = renderWithProviders(<TabBar />)
    rendered.queryClient.setQueryData(endpointListQueryKey(projectId), [ep1, named])
    rendered.rerender(<TabBar />)

    expect(screen.getByText(named.name)).toHaveAttribute('title', named.name)
    expect(screen.getByText(ep1.path)).toHaveAttribute('title', ep1.path)
  })

  it("gives a Project Settings tab's project name its full text on hover (UI-07)", () => {
    const settingsTab = { type: 'project' as const, id: `project-${projectId}`, endpointId: '', projectId, label: 'A project with a very long name indeed' }
    useUIStore.setState({ openTabs: [settingsTab], activeTabId: settingsTab.id })
    renderTabBar()

    expect(screen.getByText(settingsTab.label)).toHaveAttribute('title', settingsTab.label)
  })

  it('renders the correct method for each tab when multiple tabs are open', () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    expect(screen.getByText('GET')).toBeInTheDocument()
    expect(screen.getByText('POST')).toBeInTheDocument()
  })

  // ── Interaction ────────────────────────────────────────────────────────────

  // ── Example tabs ───────────────────────────────────────────────────────────

  it("labels an Example tab with the example's name and never shows an unsaved dot", () => {
    const example = mockExamples[0]
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }
    useUIStore.setState({ openTabs: [tab(ep1), exampleTab], activeTabId: exampleTab.id, saveStatus: { [exampleTab.id]: 'unsaved' } })
    const rendered = renderWithProviders(<TabBar />)
    rendered.queryClient.setQueryData(endpointListQueryKey(projectId), mockEndpoints)
    rendered.queryClient.setQueryData(exampleListQueryKey(ep1.id), mockExamples)
    rendered.rerender(<TabBar />)

    const exampleTabEl = screen.getByRole('tab', { name: new RegExp(example.name) })
    expect(exampleTabEl).toHaveAttribute('aria-selected', 'true')
    expect(exampleTabEl).toHaveAttribute('title', `Example of ${ep1.name || ep1.path}`)
    expect(within(exampleTabEl).getByText(example.name)).toHaveAttribute('title', example.name)
    expect(within(exampleTabEl).queryByText('(unsaved changes)')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Close ${example.name}` })).toBeInTheDocument()
  })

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

  it('keeps the close button out of the role="tab" element, beside it, so the tab names only itself (A11Y-06)', () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    const tabEl = screen.getByRole('tab')
    const close = screen.getByRole('button', { name: 'Close /users' })
    expect(tabEl).not.toContainElement(close)
    expect(tabEl.parentElement).toContainElement(close)
    expect(tabEl).not.toHaveAccessibleName(/Close/)
  })

  it('closes only that tab when Enter is pressed on its close button, without activating it first', async () => {
    // Regression (UX-a11y-tab-close-nested): Enter on a nested × also reached the tab's own
    // Enter handler, activating the tab being closed — so the closed tab's neighbour, not the
    // tab the user was on, ended up active.
    const user = userEvent.setup()
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId }
    renderTabBarWithCache([tab(ep1), tab(ep2), scratchpad], ep1.id)
    screen.getByRole('button', { name: 'Close Scratchpad' }).focus()
    await user.keyboard('{Enter}')
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([ep1.id, ep2.id])
    expect(useUIStore.getState().activeTabId).toBe(ep1.id)
  })

  it('moves focus to the newly active tab after Enter on the active tab\'s close button', async () => {
    // Regression (UX-a11y-tab-close-focus-lost): the focused × left with its tab, dropping focus to <body>.
    const user = userEvent.setup()
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId }
    renderTabBarWithCache([tab(ep1), scratchpad], 'scratchpad')
    screen.getByRole('button', { name: 'Close Scratchpad' }).focus()
    await user.keyboard('{Enter}')
    expect(useUIStore.getState().activeTabId).toBe(ep1.id)
    expect(screen.getByRole('tab')).toHaveFocus()
  })

  it('moves focus to the still-active tab after Enter on a background tab\'s close button', async () => {
    const user = userEvent.setup()
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId }
    renderTabBarWithCache([tab(ep1), tab(ep2), scratchpad], ep2.id)
    screen.getByRole('button', { name: 'Close Scratchpad' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('tab', { selected: true })).toHaveFocus()
    expect(useUIStore.getState().activeTabId).toBe(ep2.id)
  })

  it('moves focus to the newly active tab once the unsaved-changes dialog discards and closes', async () => {
    const user = userEvent.setup()
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId }
    useUIStore.setState({ saveStatus: { [ep1.id]: 'unsaved' } })
    renderTabBarWithCache([scratchpad, tab(ep1)], ep1.id)
    screen.getByRole('button', { name: 'Close /users' }).focus()
    await user.keyboard('{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Scratchpad' })).toHaveFocus())
  })

  it('forgets a close cancelled in the unsaved-changes dialog, so a later close by another route leaves focus alone', async () => {
    const user = userEvent.setup()
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId }
    useUIStore.setState({ saveStatus: { [ep1.id]: 'unsaved' } })
    renderTabBarWithCache([scratchpad, tab(ep1)], ep1.id)
    screen.getByRole('button', { name: 'Close /users' }).focus()
    await user.keyboard('{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Discard changes' })).not.toBeInTheDocument())
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual(['scratchpad', ep1.id])

    const outside = document.createElement('input')
    document.body.appendChild(outside)
    try {
      outside.focus()
      // Another route (Alt+W, sidebar delete…) closes the same tab later.
      act(() => useUIStore.getState().closeTab(ep1.id))
      expect(outside).toHaveFocus()
    } finally {
      outside.remove()
    }
  })

  it('leaves focus alone when the close did not start from a focused close button', async () => {
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId }
    renderTabBarWithCache([tab(ep1), scratchpad], 'scratchpad')
    const outside = document.createElement('input')
    document.body.appendChild(outside)
    try {
      outside.focus()
      fireEvent.click(screen.getByRole('button', { name: 'Close Scratchpad' }))
      expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([ep1.id])
      expect(outside).toHaveFocus()
    } finally {
      outside.remove()
    }
  })

  it('lets Ctrl/Cmd+Enter on a close button reach document-level shortcuts (Send)', async () => {
    const user = userEvent.setup()
    const seen: string[] = []
    const listener = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') seen.push(e.ctrlKey ? 'ctrl' : 'meta')
    }
    document.addEventListener('keydown', listener)
    try {
      renderTabBarWithCache([tab(ep1)], ep1.id)
      screen.getByRole('button', { name: 'Close /users' }).focus()
      await user.keyboard('{Control>}{Enter}{/Control}')
      await user.keyboard('{Meta>}{Enter}{/Meta}')
      expect(seen).toEqual(['ctrl', 'meta'])
    } finally {
      document.removeEventListener('keydown', listener)
    }
  })

  it('gives the tab close button a 24×24 hit area even though its icon stays 10px (WCAG 2.2 target size)', () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.getByRole('button', { name: 'Close /users' })).toHaveClass('w-6', 'h-6')
  })

  // ── Tab-strip unsaved dot (2026-08-30 impeccable critique) ─────────────────
  //
  // Auto-save removal made "unsaved" a real, meaningful state, but nothing on the tab
  // strip itself showed it — a tab with pending edits looked identical to a saved one
  // until you tried to close it. This dot is the tab-level "dirty" signal every
  // IDE/editor gives (distinct from the in-panel SaveStatusIndicator, which only
  // exists for the currently active tab).

  it('shows no unsaved dot on a tab with no pending edits', () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.queryByText('(unsaved changes)')).not.toBeInTheDocument()
  })

  it('shows an unsaved dot on a tab with pending edits, including a background (non-active) one', () => {
    useUIStore.setState({ saveStatus: { [ep2.id]: 'unsaved' } })
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    expect(screen.getByText('(unsaved changes)')).toBeInTheDocument()
  })

  it('shows the unsaved dot in the close slot of a background tab, apart from the last-response dot, and names the state', () => {
    // ep1 is active and clean; ep2 is a dirty background tab — background tabs hide their
    // close button (opacity-0) unless hovered, so only the unsaved state can keep it visible.
    useUIStore.setState({ saveStatus: { [ep2.id]: 'unsaved' } })
    useExecutionStore.setState({
      tabs: {
        [ep2.id]: {
          status: 'success',
          response: { status: 404, statusText: 'Not Found', headers: {}, body: '', durationMs: 10 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)

    const dirtyTab = screen.getByRole('tab', { name: /\(unsaved changes\)/ })
    expect(dirtyTab).toHaveAttribute('aria-selected', 'false')
    const dirtyClose = within(dirtyTab.parentElement as HTMLElement).getByRole('button', { name: 'Close /users' })
    // The dot replaces the × inside the close button (shown again on hover/keyboard focus)
    // and keeps the slot visible on a background tab…
    expect(dirtyClose.querySelector('[data-slot="unsaved-dot"]')).not.toBeNull()
    expect(dirtyClose).toHaveClass('opacity-100')
    expect(dirtyClose).not.toHaveClass('opacity-0')
    // …while the last-response dot stays its own element outside the close slot.
    const statusDot = within(dirtyTab).getByLabelText('Last response status 404')
    expect(dirtyClose).not.toContainElement(statusDot)

    // A clean background tab keeps its close button hidden until hover/focus, with no dot.
    act(() => useUIStore.setState({ activeTabId: ep2.id, saveStatus: {} }))
    const cleanBackgroundTab = screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'false' && t.textContent?.includes('/users'))
    expect(cleanBackgroundTab).toBeDefined()
    const cleanClose = within(cleanBackgroundTab?.parentElement as HTMLElement).getByRole('button', { name: 'Close /users' })
    expect(cleanClose).toHaveClass('opacity-0')
    expect(cleanClose).not.toHaveClass('opacity-100')
    expect(cleanClose.querySelector('[data-slot="unsaved-dot"]')).toBeNull()
  })

  it('removes the unsaved dot once the tab reports saved', async () => {
    useUIStore.setState({ saveStatus: { [ep1.id]: 'unsaved' } })
    renderTabBarWithCache([tab(ep1)], ep1.id)
    expect(screen.getByText('(unsaved changes)')).toBeInTheDocument()

    useUIStore.setState({ saveStatus: { [ep1.id]: 'saved' } })
    await waitFor(() => expect(screen.queryByText('(unsaved changes)')).not.toBeInTheDocument())
  })

  it('shows what changed in a hover/focus tooltip on the close slot of an unsaved tab', async () => {
    useUIStore.setState({
      saveStatus: { [ep1.id]: 'unsaved' },
      draftChanges: {
        [ep1.id]: [{ field: 'method', label: 'Method', before: 'GET', after: 'POST' }],
      },
    })
    renderTabBarWithCache([tab(ep1)], ep1.id)

    fireEvent.focus(screen.getByRole('button', { name: 'Close /users' }))

    const heading = await screen.findByText('Changes to save:')
    expect(heading).toBeInTheDocument()
    expect(screen.getByText('Method:')).toBeInTheDocument()
    const listText = heading.parentElement?.textContent ?? ''
    expect(listText).toContain('GET')
    expect(listText).toContain('POST')
    expect(listText).toContain('→')
  })

  it('words the close-slot tooltip as not saved for a member who cannot edit the project', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: mockProjects.map((p) => ({ ...p, my_role: 'viewer', my_can_edit: false })) }),
      ),
    )
    useUIStore.setState({
      saveStatus: { [ep1.id]: 'unsaved' },
      draftChanges: {
        [ep1.id]: [{ field: 'method', label: 'Method', before: 'GET', after: 'POST' }],
      },
    })
    const { queryClient } = renderTabBarWithCache([tab(ep1)], ep1.id)
    await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())

    fireEvent.focus(screen.getByRole('button', { name: 'Close /users' }))

    expect(await screen.findByText('Changes (not saved — view only):')).toBeInTheDocument()
    expect(screen.queryByText('Changes to save:')).not.toBeInTheDocument()
  })

  // ── Unsaved-changes close confirmation (2026-08-30 auto-save removal) ──────

  it('closes an endpoint tab with no unsaved changes immediately, without a confirmation dialog', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    await user.click(screen.getAllByRole('button', { name: 'Close /users' })[0])
    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
  })

  it('shows a confirmation dialog instead of closing when the tab has unsaved changes', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    useUIStore.setState({ saveStatus: { [ep1.id]: 'unsaved' } })

    await user.click(screen.getAllByRole('button', { name: 'Close /users' })[0])

    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument()
    // Not closed yet — waiting on the user's choice in the dialog.
    expect(useUIStore.getState().openTabs).toHaveLength(2)
  })

  it('discards the draft and closes the tab when "Discard changes" is clicked', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    useUIStore.setState({
      saveStatus: { [ep1.id]: 'unsaved' },
      requestDrafts: { [ep1.id]: { method: 'POST', url: '/users', headers: [], body: '' } },
    })

    await user.click(screen.getAllByRole('button', { name: 'Close /users' })[0])
    await screen.findByText('Unsaved changes')
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))

    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(useUIStore.getState().openTabs[0].id).toBe(ep2.id)
    expect(useUIStore.getState().requestDrafts[ep1.id]).toBeUndefined()
    expect(useUIStore.getState().saveStatus[ep1.id]).toBeUndefined()
  })

  it('cancels out of the confirmation dialog without closing the tab', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    useUIStore.setState({ saveStatus: { [ep1.id]: 'unsaved' } })

    await user.click(screen.getAllByRole('button', { name: 'Close /users' })[0])
    expect(await screen.findByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    // Scoped to the dialog: focus returns to the close button, whose tooltip also says "Unsaved changes".
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(useUIStore.getState().openTabs).toHaveLength(2)
  })

  it('saves then closes the tab when "Save and close" is clicked', async () => {
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    useUIStore.setState({
      saveStatus: { [ep1.id]: 'unsaved' },
      requestDrafts: { [ep1.id]: { method: 'POST', url: '/users', headers: [], body: '' } },
    })

    await user.click(screen.getAllByRole('button', { name: 'Close /users' })[0])
    await screen.findByText('Unsaved changes')
    // The project list (the member's edit right) loads alongside the dialog.
    await user.click(await screen.findByRole('button', { name: 'Save and close' }))

    await waitFor(() => expect(useUIStore.getState().openTabs).toHaveLength(1))
    expect(useUIStore.getState().openTabs[0].id).toBe(ep2.id)
  })

  it('offers no "Save and close" to a member who cannot edit the project (UX-readonly-save-offered)', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: mockProjects.map((p) => ({ ...p, my_role: 'viewer', my_can_edit: false })) }),
      ),
    )
    const user = userEvent.setup()
    const { queryClient } = renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    useUIStore.setState({ saveStatus: { [ep1.id]: 'unsaved' } })
    await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())

    await user.click(screen.getAllByRole('button', { name: 'Close /users' })[0])
    const dialog = await screen.findByRole('dialog', { name: 'Unsaved changes' })

    expect(within(dialog).getByText(/can.t be saved \(view only\)/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Discard changes' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Save and close' })).not.toBeInTheDocument()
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

  it("finds an Example tab in the overflow filter by the example's name", async () => {
    const user = userEvent.setup()
    const example = mockExamples[0]
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }
    const rendered = renderTabBarWithCache([tab(ep1), exampleTab], ep1.id)
    rendered.queryClient.setQueryData(exampleListQueryKey(ep1.id), mockExamples)
    rendered.rerender(<TabBar />)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('2 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    await user.type(within(menu).getByPlaceholderText('Filter open tabs…'), example.name)
    expect(within(menu).getAllByRole('listitem')).toHaveLength(1)
    expect(within(menu).getByText(example.name)).toBeInTheDocument()
  })

  it('lists overflow rows as list items whose open and close buttons are siblings (A11Y-06)', async () => {
    // Regression (UX-a11y-overflow-row-close-nested): each row was a role="option" with the ×
    // nested inside it, so the option's name swallowed "Close …".
    const user = userEvent.setup()
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('2 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    expect(within(menu).queryByRole('option')).not.toBeInTheDocument()
    const list = within(menu).getByRole('list', { name: 'Open tabs' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    const [openButton, closeButton] = within(rows[0]).getAllByRole('button')
    expect(openButton).not.toContainElement(closeButton)
    expect(openButton).toHaveAttribute('aria-current', 'true')
    expect(openButton).not.toHaveAccessibleName(/Close/)
    expect(closeButton).toHaveAccessibleName('Close /users')
    expect(within(rows[1]).getAllByRole('button')[0]).not.toHaveAttribute('aria-current')
  })

  it('closes a tab from its overflow row with Enter on the × and keeps focus in the menu', async () => {
    const user = userEvent.setup()
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId }
    renderTabBarWithCache([tab(ep1), tab(ep2), scratchpad], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('3 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    within(menu).getByRole('button', { name: 'Close Scratchpad' }).focus()
    await user.keyboard('{Enter}')
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([ep1.id, ep2.id])
    expect(useUIStore.getState().activeTabId).toBe(ep1.id)
    expect(within(menu).getByLabelText('Filter open tabs')).toHaveFocus()
  })

  it('moves focus to the active tab when closing from the overflow menu leaves nothing overflowing', async () => {
    // The menu unmounts once the strip fits, so focusing its filter box would drop focus to <body>.
    const user = userEvent.setup()
    const scratchpad: WorkspaceTab = { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId }
    renderTabBarWithCache([tab(ep1), tab(ep2), scratchpad], ep1.id)
    const tablist = screen.getByRole('tablist')
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 700 })
    fireEvent.scroll(tablist)

    await user.click(screen.getByLabelText('3 open tabs — show all'))
    const menu = await screen.findByRole('dialog')
    within(menu).getByRole('button', { name: 'Close Scratchpad' }).focus()
    mockScrollGeometry(tablist, { scrollLeft: 0, clientWidth: 400, scrollWidth: 400 })
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByLabelText(/open tabs — show all/i)).not.toBeInTheDocument())
    expect(screen.getByRole('tab', { selected: true })).toHaveFocus()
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

  it("gives a truncated Workflow tab name its full name on hover (UI-07)", () => {
    useUIStore.setState({ openTabs: [scenarioTab(suite.id)], activeTabId: suite.id })
    const rendered = renderTabBar()
    rendered.queryClient.setQueryData(scenarioSuitesQueryKey(projectId), [suite])
    rendered.rerender(<TabBar />)

    expect(screen.getByText(suite.name)).toHaveAttribute('title', suite.name)
  })

  it('renders "Untitled Workflow" (italic) for an unsaved Workflow tab with no matching suite', () => {
    const tempId = crypto.randomUUID()
    useUIStore.setState({ openTabs: [scenarioTab(tempId)], activeTabId: tempId })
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

  it('closes a restored Workflow tab whose suite is gone, even when it is not the active tab', async () => {
    const missing = '01JRTEST000000SCEN0000099' // a saved ULID not in the project's suites
    useUIStore.setState({
      openTabs: [scenarioTab(suite.id), scenarioTab(missing)],
      activeTabId: suite.id,
    })
    const rendered = renderTabBar()
    // While the suite list is still loading (undefined), nothing is closed.
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([suite.id, missing])

    rendered.queryClient.setQueryData(scenarioSuitesQueryKey(projectId), [suite])
    rendered.rerender(<TabBar />)

    await waitFor(() => expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([suite.id]))
    expect(screen.getByText(suite.name)).toBeInTheDocument()
    // An app-driven close must not land on the Reopen Closed Tab list (FE-10).
    expect(useUIStore.getState().recentlyClosed.map((c) => c.tab.id)).not.toContain(missing)
  })

  it('marks a Workflow tab with unsaved edits with the dot and asks before closing it', async () => {
    const user = userEvent.setup()
    useUIStore.getState().seedScenarioDraft(suite.id, defaultForm(suite))
    useUIStore.setState({
      openTabs: [scenarioTab(suite.id)],
      activeTabId: suite.id,
      saveStatus: { [suite.id]: 'unsaved' },
    })
    const rendered = renderTabBar()
    rendered.queryClient.setQueryData(scenarioSuitesQueryKey(projectId), [suite])
    rendered.rerender(<TabBar />)

    expect(screen.getByText('(unsaved changes)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: `Close ${suite.name}` }))
    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByText(`\u201c${suite.name}\u201d has unsaved changes. Cancel to go back and save it, or discard the changes and close.`)).toBeInTheDocument()
    // There is no Save here: the draft lives in the editor, so the choices are go back or discard.
    expect(screen.queryByRole('button', { name: /save and close/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(useUIStore.getState().openTabs).toHaveLength(0)
    // Discard really discards: the kept draft and the unsaved flag go too.
    expect(useUIStore.getState().scenarioDrafts[suite.id]).toBeUndefined()
    expect(useUIStore.getState().saveStatus[suite.id]).toBeUndefined()
  })

  it('names a brand-new unsaved Workflow "Untitled Workflow" in the discard prompt, as its tab does', async () => {
    const user = userEvent.setup()
    const tempId = crypto.randomUUID()
    useUIStore.getState().seedScenarioDraft(tempId, defaultForm(suite))
    useUIStore.setState({
      openTabs: [scenarioTab(tempId)],
      activeTabId: tempId,
      saveStatus: { [tempId]: 'unsaved' },
    })
    const rendered = renderTabBar()
    rendered.queryClient.setQueryData(scenarioSuitesQueryKey(projectId), [suite])
    rendered.rerender(<TabBar />)

    await user.click(screen.getByRole('button', { name: 'Close Untitled Workflow' }))
    expect(screen.getByText('\u201cUntitled Workflow\u201d has unsaved changes. Cancel to go back and save it, or discard the changes and close.')).toBeInTheDocument()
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

  // ── Mouse-wheel horizontal scroll (browser-tab-strip parity) ───────────────
  // A plain vertical wheel gesture (mouse wheel, or a trackpad two-finger scroll that
  // reports mostly deltaY) should scroll the strip horizontally, the way every browser's
  // own tab strip behaves. A trackpad's native horizontal swipe (deltaX-dominant) must
  // pass through untouched rather than being fought.

  describe('mouse-wheel horizontal scroll', () => {
    function stubScrollLeft(el: HTMLElement) {
      let value = 0
      Object.defineProperty(el, 'scrollLeft', {
        get: () => value,
        set: (v: number) => { value = v },
        configurable: true,
      })
      return () => value
    }

    it('scrolls the strip horizontally on a vertical wheel gesture', () => {
      renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
      const tablist = screen.getByRole('tablist')
      const getScrollLeft = stubScrollLeft(tablist)

      fireEvent.wheel(tablist, { deltaY: 40, deltaX: 0 })

      expect(getScrollLeft()).toBe(40)
    })

    it('leaves scrollLeft untouched for a deltaX-dominant (native horizontal swipe) gesture', () => {
      renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
      const tablist = screen.getByRole('tablist')
      const getScrollLeft = stubScrollLeft(tablist)

      fireEvent.wheel(tablist, { deltaY: 5, deltaX: 30 })

      expect(getScrollLeft()).toBe(0)
    })

    it('ignores a wheel event with no vertical delta', () => {
      renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
      const tablist = screen.getByRole('tablist')
      const getScrollLeft = stubScrollLeft(tablist)

      fireEvent.wheel(tablist, { deltaY: 0, deltaX: 0 })

      expect(getScrollLeft()).toBe(0)
    })
  })

  // ── Tab right-click context menu (browser-tab-strip parity) ────────────────

  describe('tab context menu', () => {
    function scratchpadTab() {
      return { type: 'scratchpad' as const, id: 'scratchpad', endpointId: '', projectId: '' }
    }

    it('Copy link on an endpoint tab copies its ?p=&e= address; other tabs have none', async () => {
      const writeText = vi.spyOn(navigator.clipboard, 'writeText')
      renderTabBarWithCache([tab(ep1), scratchpadTab()], ep1.id)
      fireEvent.contextMenu(screen.getAllByRole('tab')[0])
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy link' }))
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/workspace?p=${projectId}&e=${ep1.id}`)
      writeText.mockRestore()
    })

    it('shows Close, Close Others, Close All, Close Tabs to the Right/Left on right-click', async () => {
      renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
      fireEvent.contextMenu(screen.getAllByRole('tab')[0])

      expect(await screen.findByRole('menuitem', { name: 'Close' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'Close Others' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'Close All' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'Close Tabs to the Right' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'Close Tabs to the Left' })).toBeInTheDocument()
    })

    it('disables "Close Tabs to the Left" on the first tab and "Close Tabs to the Right" on the last tab', async () => {
      renderTabBarWithCache([tab(ep1), tab(ep2), scratchpadTab()], ep1.id)
      const tabs = screen.getAllByRole('tab')

      fireEvent.contextMenu(tabs[0])
      expect(await screen.findByRole('menuitem', { name: 'Close Tabs to the Left' })).toHaveAttribute('data-disabled')
      expect(screen.getByRole('menuitem', { name: 'Close Tabs to the Right' })).not.toHaveAttribute('data-disabled')
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

      fireEvent.contextMenu(tabs[2])
      expect(await screen.findByRole('menuitem', { name: 'Close Tabs to the Right' })).toHaveAttribute('data-disabled')
      expect(screen.getByRole('menuitem', { name: 'Close Tabs to the Left' })).not.toHaveAttribute('data-disabled')
    })

    it('closes only this tab when "Close" is clicked', async () => {
      const user = userEvent.setup()
      renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
      fireEvent.contextMenu(screen.getAllByRole('tab')[0])
      await user.click(await screen.findByRole('menuitem', { name: 'Close' }))

      expect(useUIStore.getState().openTabs).toHaveLength(1)
      expect(useUIStore.getState().openTabs[0].id).toBe(ep2.id)
    })

    it('closes every other tab when "Close Others" is clicked', async () => {
      const user = userEvent.setup()
      renderTabBarWithCache([tab(ep1), tab(ep2), scratchpadTab()], ep1.id)
      fireEvent.contextMenu(screen.getAllByRole('tab')[0])
      await user.click(await screen.findByRole('menuitem', { name: 'Close Others' }))

      expect(useUIStore.getState().openTabs).toHaveLength(1)
      expect(useUIStore.getState().openTabs[0].id).toBe(ep1.id)
    })

    it('closes every tab when "Close All" is clicked', async () => {
      const user = userEvent.setup()
      renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
      fireEvent.contextMenu(screen.getAllByRole('tab')[0])
      await user.click(await screen.findByRole('menuitem', { name: 'Close All' }))

      expect(useUIStore.getState().openTabs).toHaveLength(0)
    })

    it('closes only the tabs to the right of the clicked tab', async () => {
      const user = userEvent.setup()
      renderTabBarWithCache([tab(ep1), tab(ep2), scratchpadTab()], ep1.id)
      fireEvent.contextMenu(screen.getAllByRole('tab')[0])
      await user.click(await screen.findByRole('menuitem', { name: 'Close Tabs to the Right' }))

      expect(useUIStore.getState().openTabs).toHaveLength(1)
      expect(useUIStore.getState().openTabs[0].id).toBe(ep1.id)
    })

    it('closes only the tabs to the left of the clicked tab', async () => {
      const user = userEvent.setup()
      renderTabBarWithCache([tab(ep1), tab(ep2), scratchpadTab()], ep1.id)
      fireEvent.contextMenu(screen.getAllByRole('tab')[2])
      await user.click(await screen.findByRole('menuitem', { name: 'Close Tabs to the Left' }))

      expect(useUIStore.getState().openTabs).toHaveLength(1)
      expect(useUIStore.getState().openTabs[0].id).toBe('scratchpad')
    })

    it('routes a batch close through the unsaved-changes guard when a target tab is unsaved', async () => {
      const user = userEvent.setup()
      renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
      useUIStore.setState({ saveStatus: { [ep2.id]: 'unsaved' } })
      fireEvent.contextMenu(screen.getAllByRole('tab')[0])
      await user.click(await screen.findByRole('menuitem', { name: 'Close Others' }))

      expect(await screen.findByText('Unsaved changes')).toBeInTheDocument()
      expect(useUIStore.getState().openTabs).toHaveLength(2)
    })
  })

  it("names a folder check tab after its folder as it is now, not as it was when opened", async () => {
    const folder = mockFolders[0]
    useUIStore.setState({
      openTabs: [{ type: 'folder-check', id: `folder-check:${folder.id}`, endpointId: '', folderId: folder.id, label: 'Old name', projectId }],
      activeTabId: `folder-check:${folder.id}`,
    })
    renderTabBar()

    await waitFor(() => expect(screen.getByRole('tab')).toHaveTextContent(folder.name))
  })
})
