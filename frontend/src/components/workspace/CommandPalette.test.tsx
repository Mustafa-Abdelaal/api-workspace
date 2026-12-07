import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import {
  authAreasHandler,
  makeAuthArea,
  makeAuthLogin,
  mockUser,
  mockProjects,
  mockEndpoints,
  mockResources,
  mockScenarioSuites,
  setMockGlobalVariables,
} from '@/test/handlers'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import type { AuthArea } from '@/types/authArea'
import { CommandPalette } from './CommandPalette'
import { PRESELECT_FIRST_ROW } from '@/lib/searchEverywhere'
import { URLBar } from '@/features/request/components/URLBar'

const API = 'http://localhost:8000/api'
const [projectA, projectB] = mockProjects

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

vi.mock('@/lib/downloadPostmanExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/downloadPostmanExport')>()
  return { ...actual, downloadPostmanExport: vi.fn() }
})

import { downloadPostmanExport } from '@/lib/downloadPostmanExport'

const mockEnvironment = {
  id: 'env-in-beta',
  project_id: projectB.id,
  name: 'Staging',
  is_active: false,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

function renderPalette(open = true) {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  useUIStore.setState({
    openTabs: [],
    activeTabId: null,
    requestDrafts: {},
    theme: 'dark',
    shortcutsDialogTrigger: 0,
    postmanWordsDialogTrigger: 0,
    importEntrypointTrigger: 0,
    newEndpointTrigger: 0,
    pendingNewFolderProjectId: null,
    recentSearchQueries: [],
    selectedProjectId: null,
    activeEnvironmentId: null,
    fieldManagerResourceId: null,
    activeScenarioSuiteId: null,
    openScenarioSuiteTrigger: 0,
    isCreatingProject: false,
    recentEndpoints: [],
    recentSends: [],
    pendingSendLoad: null,
    sendActiveRequestTrigger: 0,
    runActiveScenarioSuiteTrigger: 0,
    globalVariablesPanelOpen: false,
    pendingVariableKeyToFocus: null,
    pendingVariableEnvironmentIdToFocus: null,
    pendingGlobalVariableKeyToFocus: null,
  })
  const onOpenChange = vi.fn()
  const rendered = renderWithProviders(<CommandPalette open={open} onOpenChange={onOpenChange} />)
  return { onOpenChange, ...rendered }
}

describe('CommandPalette (2026-08-22 command-palette slice)', () => {
  it('renders nothing when closed', () => {
    renderPalette(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders the search input, focused, when open', async () => {
    renderPalette(true)
    await waitFor(() => expect(screen.getByRole('textbox', { name: /search everywhere/i })).toHaveFocus())
  })

  it('shows only the key hint when the query is empty', () => {
    renderPalette(true)
    expect(screen.getByText('↑↓ move · Enter open')).toBeInTheDocument()
    expect(screen.queryByText(/press shift twice/i)).not.toBeInTheDocument()
  })

  it('lists the context-free commands when the query is empty, and only those without a request, workflow or environment', () => {
    renderPalette(true)
    expect(screen.getByText('Commands')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /new project/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import postman \/ openapi/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import curl/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /send request/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /run workflow/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /switch environment/i })).not.toBeInTheDocument()
  })

  it('"Reopen closed tab" brings back the last closed tab and closes the palette', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    act(() => {
      const s = useUIStore.getState()
      s.openTab({ type: 'endpoint', id: 'ep-gone', endpointId: 'ep-gone', projectId: projectA.id })
      s.closeTab('ep-gone')
    })
    await user.click(await screen.findByRole('button', { name: /reopen closed tab/i }))
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual(['ep-gone'])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('lists recently opened endpoints when the query is empty and opens one on click', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    useUIStore.setState({
      recentEndpoints: [{ endpointId: 'ep-recent', projectId: projectB.id, method: 'GET', name: 'List widgets', path: '/widgets' }],
    })
    expect(await screen.findByText('Recently opened')).toBeInTheDocument()
    const row = screen.getByRole('button', { name: /list widgets/i })
    expect(row).toHaveTextContent('/widgets')
    await user.click(row)

    expect(useUIStore.getState().selectedProjectId).toBe(projectB.id)
    expect(useUIStore.getState().activeTabId).toBe('ep-recent')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('lists "My recent sends" when the query is empty and opens the endpoint with the send pending on click', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    useUIStore.setState({
      recentSends: [{
        id: 'hist-1', endpointId: 'ep-sent', projectId: projectB.id, method: 'POST', name: 'Create widget',
        url: 'https://api.example.com/widgets', status: 201, sentAt: new Date().toISOString(), environmentName: 'Staging',
      }],
    })
    expect(await screen.findByText('My recent sends')).toBeInTheDocument()
    const row = screen.getByRole('button', { name: 'Load into Run: POST Create widget' })
    expect(row).toHaveTextContent('201')
    expect(row).toHaveAttribute('title', expect.stringContaining('Staging'))
    await user.click(row)

    expect(useUIStore.getState().selectedProjectId).toBe(projectB.id)
    expect(useUIStore.getState().activeTabId).toBe('ep-sent')
    expect(useUIStore.getState().pendingSendLoad).toEqual({ entryId: 'hist-1', endpointId: 'ep-sent' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('offers Send request for an open request tab, previewing it, and bumps the guarded send trigger instead of sending itself', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: projectA.id }],
      activeTabId: 'ep-1',
      requestDrafts: { 'ep-1': { method: 'POST', url: '/orders', headers: [], body: '' } },
    })
    const row = await screen.findByRole('button', { name: /send request/i })
    expect(row).toHaveTextContent('POST /orders')
    await user.click(row)
    expect(useUIStore.getState().sendActiveRequestTrigger).toBe(1)
    expect(useUIStore.getState().sendActiveRequestTabId).toBe('ep-1')
  })

  it('offers Send request for an open History tab too, since its Send sends as recorded', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    useUIStore.setState({
      openTabs: [{ type: 'history', id: 'history:row-1', endpointId: 'ep-1', projectId: projectA.id }],
      activeTabId: 'history:row-1',
      requestDrafts: { 'history:row-1': { method: 'POST', url: 'https://api.example.com/orders', headers: [], body: '' } },
    })
    await user.click(await screen.findByRole('button', { name: /send request/i }))
    expect(useUIStore.getState().sendActiveRequestTabId).toBe('history:row-1')
  })

  describe('split commands (UX-split-view)', () => {
    const tabA = { type: 'endpoint' as const, id: 'ep-1', endpointId: 'ep-1', projectId: projectA.id }
    const tabB = { type: 'endpoint' as const, id: 'ep-2', endpointId: 'ep-2', projectId: projectA.id }

    it('offers no split command with one tab open', async () => {
      renderPalette(true)
      useUIStore.setState({ openTabs: [tabA], activeTabId: tabA.id })
      await screen.findByRole('button', { name: /send request/i })
      expect(screen.queryByRole('button', { name: /split right/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /split down/i })).not.toBeInTheDocument()
    })

    it('with two tabs, Split right and Split down put the open tab in a second pane', async () => {
      const user = userEvent.setup()
      renderPalette(true)
      useUIStore.setState({ openTabs: [tabA, tabB], activeTabId: tabB.id })
      expect(await screen.findByRole('button', { name: /split down/i })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /split right/i }))
      expect(useUIStore.getState().split?.direction).toBe('right')
      expect(useUIStore.getState().split?.secondIds).toEqual([tabB.id])
    })

    it('with a split open, one "Move to other pane" command replaces them and moves the open tab', async () => {
      const user = userEvent.setup()
      renderPalette(true)
      useUIStore.setState({ openTabs: [tabA, tabB], activeTabId: tabB.id })
      act(() => useUIStore.getState().splitTab(tabB.id, 'right'))
      const move = await screen.findByRole('button', { name: /move to other pane/i })
      expect(screen.queryByRole('button', { name: /split right/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /split down/i })).not.toBeInTheDocument()
      await user.click(move)
      // The second pane's only tab moved to the first pane, so the split ends.
      expect(useUIStore.getState().split).toBeNull()
    })

    it('"Focus other pane" moves the focus to the other pane and keeps it there', async () => {
      const user = userEvent.setup()
      const pane = document.createElement('section')
      pane.dataset.pane = 'first'
      pane.tabIndex = -1
      document.body.append(pane)
      renderPalette(true)
      useUIStore.setState({ openTabs: [tabA, tabB], activeTabId: tabB.id })
      act(() => useUIStore.getState().splitTab(tabB.id, 'right'))
      await user.click(await screen.findByRole('button', { name: /focus other pane/i }))
      expect(useUIStore.getState().activeTabId).toBe(tabA.id)
      await waitFor(() => expect(document.activeElement).toBe(pane))
      pane.remove()
    })
  })

  it('offers Run workflow for the open Workflow tab and bumps the guarded run trigger for it', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects/${projectA.id}/scenario-suites`, () => HttpResponse.json({ data: mockScenarioSuites })))
    const suite = mockScenarioSuites[0]
    renderPalette(true)
    useUIStore.setState({
      openTabs: [{ type: 'scenario', id: suite.id, endpointId: '', projectId: projectA.id }],
      activeTabId: suite.id,
    })
    const row = await screen.findByRole('button', { name: /run workflow/i })
    expect(row).toHaveTextContent(suite.name)
    await user.click(row)
    expect(useUIStore.getState().activeScenarioSuiteId).toBe(suite.id)
    expect(useUIStore.getState().selectedProjectId).toBe(projectA.id)
    expect(useUIStore.getState().runActiveScenarioSuiteTrigger).toBe(1)
  })

  it('Switch environment lists the selected project\'s environments and activates the picked one', async () => {
    const user = userEvent.setup()
    const production = { ...mockEnvironment, id: 'env-prod', project_id: projectB.id, name: 'Production' }
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment, production] })),
      http.post(`${API}/environments/${production.id}/activate`, () => HttpResponse.json({ data: { ...production, is_active: true } })),
    )
    renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectB.id })
    await user.click(await screen.findByRole('button', { name: /switch environment/i }))

    const input = screen.getByRole('textbox', { name: 'Switch environment' })
    expect(input).toHaveFocus()
    expect(screen.getByRole('button', { name: /staging/i })).toBeInTheDocument()
    await user.type(input, 'prod')
    expect(screen.queryByRole('button', { name: /staging/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /production/i }))

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe(production.id))
  })

  it('Switch login lists every login with its area and switches to the picked one (ADR 039)', async () => {
    const user = userEvent.setup()
    const activated: string[] = []
    const seller = makeAuthLogin(projectB.id, { id: 'login-seller', name: 'Seller', auth_type: 'bearer', auth_config: { type: 'bearer', token: 's' } })
    const buyer = makeAuthLogin(projectB.id, { id: 'login-buyer', name: 'Buyer', auth_type: 'bearer', auth_config: { type: 'bearer', token: 'b' } })
    const area = makeAuthArea(projectB.id, { logins: [seller, buyer], active_login_id: seller.id })
    let respond: () => void = () => {}
    const answered = new Promise<void>((resolve) => { respond = resolve })
    server.use(
      authAreasHandler(projectB.id, [area]),
      http.post(`${API}/auth-logins/:id/activate`, async ({ params }) => {
        activated.push(String(params.id))
        await answered
        return HttpResponse.json({ data: { ...area, active_login_id: String(params.id) } })
      }),
    )
    useUIStore.setState({ selectedProjectId: projectB.id })
    const { rerender, onOpenChange, queryClient } = renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectB.id })
    await user.click(await screen.findByRole('button', { name: /switch login.*Seller · All endpoints/i }))

    expect(screen.getByRole('textbox', { name: 'Switch login' })).toHaveFocus()
    expect(screen.getByRole('button', { name: /Seller.*Active.*All endpoints/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Buyer/ }))
    await waitFor(() => expect(activated).toEqual(['login-buyer']))

    // The palette closes while the switch is still out; the project's areas still get the new login.
    rerender(<CommandPalette open={false} onOpenChange={onOpenChange} />)
    respond()
    await waitFor(() =>
      expect(queryClient.getQueryData<AuthArea[]>(authAreasQueryKey(projectB.id))?.[0].active_login_id).toBe('login-buyer'),
    )
  })

  it('offers no Switch login while the project has one login', async () => {
    server.use(authAreasHandler(projectB.id, [makeAuthArea(projectB.id)]))
    renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectB.id })
    await screen.findByRole('button', { name: /new project/i })
    expect(screen.queryByRole('button', { name: /switch login/i })).not.toBeInTheDocument()
  })

  it('Backspace in an empty Switch environment field goes back to search', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })))
    renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectB.id })
    await user.click(await screen.findByRole('button', { name: /switch environment/i }))
    await user.keyboard('{Backspace}')
    expect(screen.getByRole('textbox', { name: /search everywhere/i })).toBeInTheDocument()
  })

  it('ArrowDown from the empty field focuses the first listed command', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    const input = screen.getByRole('textbox', { name: /search everywhere/i })
    await waitFor(() => expect(input).toHaveFocus())
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: /new project/i })).toHaveFocus()
  })

  it('selects an environment variable result: opens the Variables panel on that environment with the key to focus', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
      http.get(`${API}/environments/${mockEnvironment.id}/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'var-1', environment_id: mockEnvironment.id, key: 'tenant_slug', value: 'acme', created_at: '', updated_at: '' }],
        }),
      ),
    )
    const { onOpenChange } = renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'tenant')
    await user.click(await screen.findByRole('button', { name: /tenant_slug/i }))

    const state = useUIStore.getState()
    expect(state.globalVariablesPanelOpen).toBe(true)
    expect(state.globalVariablesPanelTab).toBe('project')
    expect(state.selectedProjectId).toBe(projectB.id)
    expect(state.pendingVariableKeyToFocus).toBe('tenant_slug')
    expect(state.pendingVariableEnvironmentIdToFocus).toBe(mockEnvironment.id)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('selects a Global variable result: opens the Variables panel on the Global tab with the key to focus', async () => {
    const user = userEvent.setup()
    setMockGlobalVariables([{ key: 'my_personal_token', value: 'secret' }])
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'personal')
    await user.click(await screen.findByRole('button', { name: /my_personal_token/i }))

    const state = useUIStore.getState()
    expect(state.globalVariablesPanelOpen).toBe(true)
    expect(state.globalVariablesPanelTab).toBe('global')
    expect(state.pendingGlobalVariableKeyToFocus).toBe('my_personal_token')
  })

  it('shows recent searches when the query is empty and some exist', () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ recentSearchQueries: ['widget', 'staging'] })
    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} />)
    expect(screen.getByText('Recent searches')).toBeInTheDocument()
    expect(screen.getByText('widget')).toBeInTheDocument()
    expect(screen.getByText('staging')).toBeInTheDocument()
  })

  it('fills the query when a recent search is clicked, which surfaces results instead of the recents list', async () => {
    const user = userEvent.setup()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ recentSearchQueries: [projectB.name] })
    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: projectB.name }))
    expect(screen.getByRole('textbox', { name: /search everywhere/i })).toHaveValue(projectB.name)
    expect(screen.queryByText('Recent searches')).not.toBeInTheDocument()
  })

  it('selects an endpoint result: opens its project + tab, records it as a recent endpoint, records the query, and closes', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
    )
    const { onOpenChange } = renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'widget')
    await user.click(await screen.findByRole('button', { name: /widgets/i }))

    expect(useUIStore.getState().selectedProjectId).toBe(projectB.id)
    expect(useUIStore.getState().activeTabId).toBe('ep-in-beta')
    expect(useUIStore.getState().recentEndpoints[0]?.endpointId).toBe('ep-in-beta')
    expect(useUIStore.getState().recentSearchQueries).toEqual(['widget'])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('selects a resource result: opens the field manager for it', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects/${projectA.id}/resources`, () => HttpResponse.json({ data: mockResources })))
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'UserResource')
    await user.click(await screen.findByRole('button', { name: /UserResource/i }))

    expect(useUIStore.getState().selectedProjectId).toBe(projectA.id)
    expect(useUIStore.getState().fieldManagerResourceId).toBe(mockResources[0].id)
  })

  it('selects a workflow result: opens its run/view dialog', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects/${projectA.id}/scenario-suites`, () => HttpResponse.json({ data: mockScenarioSuites })))
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'Coupon Race')
    await user.click(await screen.findByRole('button', { name: /Coupon Race/i }))

    expect(useUIStore.getState().selectedProjectId).toBe(projectA.id)
    expect(useUIStore.getState().activeScenarioSuiteId).toBe(mockScenarioSuites[0].id)
    expect(useUIStore.getState().openScenarioSuiteTrigger).toBeGreaterThan(0)
  })

  it('selects an environment result: activates it', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
      http.post(`${API}/environments/${mockEnvironment.id}/activate`, () =>
        HttpResponse.json({ data: { ...mockEnvironment, is_active: true } }),
      ),
    )
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'Staging')
    await user.click(await screen.findByRole('button', { name: /Staging/i }))

    expect(useUIStore.getState().selectedProjectId).toBe(projectB.id)
    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe(mockEnvironment.id))
  })

  it('reverts the optimistic activeEnvironmentId when the server-side activate call fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
      http.post(`${API}/environments/${mockEnvironment.id}/activate`, () =>
        HttpResponse.json({ message: 'Server error.' }, { status: 500 }),
      ),
    )
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'Staging')
    await user.click(await screen.findByRole('button', { name: /Staging/i }))

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBeNull())
  })

  it('keeps the activeEnvironmentId when the activate call never reaches the server', async () => {
    const user = userEvent.setup()
    const toastError = vi.spyOn(toast, 'error')
    let activateCalled = false
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
      http.post(`${API}/environments/${mockEnvironment.id}/activate`, () => {
        activateCalled = true
        return HttpResponse.error()
      }),
    )
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'Staging')
    await user.click(await screen.findByRole('button', { name: /Staging/i }))

    await waitFor(() => expect(activateCalled).toBe(true))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Failed to activate environment'))
    expect(useUIStore.getState().activeEnvironmentId).toBe(mockEnvironment.id)
  })

  it('selects the "Toggle theme" action: toggles the theme and closes', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'theme')
    await user.click(await screen.findByRole('button', { name: /toggle theme/i }))

    expect(useUIStore.getState().theme).toBe('light')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('lists Import Postman / OpenAPI and Import cURL when typing "import"', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'import')
    expect(await screen.findByRole('button', { name: /import postman \/ openapi/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import curl/i })).toBeInTheDocument()
  })

  it('selecting Import Postman / OpenAPI bumps the entrypoint trigger and closes', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'import')
    await user.click(await screen.findByRole('button', { name: /import postman \/ openapi/i }))
    expect(useUIStore.getState().importEntrypointTrigger).toBe(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('selecting Import cURL opens the cURL import dialog', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'curl')
    await user.click(await screen.findByRole('button', { name: /import curl/i }))
    expect(useUIStore.getState().curlImportDialogOpen).toBe(true)
  })

  it('lists Coming from Postman next to Keyboard shortcuts', () => {
    renderPalette(true)
    const shortcuts = screen.getByRole('button', { name: /keyboard shortcuts/i })
    const postman = screen.getByRole('button', { name: /coming from postman/i })
    // The two help commands are neighbours in the empty-box command list's DOM order.
    const buttons = Array.from(shortcuts.closest('[role="dialog"]')!.querySelectorAll<HTMLElement>('button'))
    expect(buttons.indexOf(postman)).toBe(buttons.indexOf(shortcuts) + 1)
  })

  it('selecting Coming from Postman bumps the dialog trigger and closes', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'coming from postman')
    await user.click(await screen.findByRole('button', { name: /coming from postman/i }))
    expect(useUIStore.getState().postmanWordsDialogTrigger).toBe(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('Export to Postman downloads and toasts success, or toasts failure', async () => {
    const user = userEvent.setup()
    vi.mocked(downloadPostmanExport).mockResolvedValue({ fileName: 'Shop API.postman_collection.json', endpointCount: 1, environmentNames: [] })
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [projectA] })))
    const { onOpenChange } = renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectA.id })
    await waitFor(() => expect(screen.getByRole('textbox', { name: /search everywhere/i })).toBeInTheDocument())
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'export')
    await user.click(await screen.findByRole('button', { name: /export to postman/i }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Exported Shop API.postman_collection.json'))
    expect(vi.mocked(downloadPostmanExport)).toHaveBeenCalledWith(projectA)
    expect(onOpenChange).toHaveBeenCalledWith(false)

    // rejected path
    vi.mocked(downloadPostmanExport).mockRejectedValue(new Error('boom'))
    vi.mocked(toast.success).mockClear()
    vi.mocked(toast.error).mockClear()
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'export')
    await user.click(await screen.findByRole('button', { name: /export to postman/i }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Export failed'))
  })

  it('Copy link appears for an open endpoint tab and copies its address', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [projectA] })))
    renderPalette(true)
    useUIStore.setState({
      selectedProjectId: projectA.id,
      openTabs: [{ type: 'endpoint', id: 'ep-9', endpointId: 'ep-9', projectId: projectA.id }],
      activeTabId: 'ep-9',
    })
    await waitFor(() => expect(screen.getByRole('textbox', { name: /search everywhere/i })).toBeInTheDocument())
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'copy link')
    await user.click(await screen.findByRole('button', { name: /copy link/i }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/workspace?p=${projectA.id}&e=ep-9`))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Link copied'))
    writeText.mockRestore()
  })

  it('offers no Copy link command when no endpoint tab is open', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'copy link')
    expect(screen.queryByRole('button', { name: /copy link/i })).not.toBeInTheDocument()
  })

  it('finds Project settings by "settings" and opens the open project\'s Settings tab', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [projectA] })))
    const { onOpenChange } = renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectA.id })
    await waitFor(() => expect(screen.getByRole('textbox', { name: /search everywhere/i })).toBeInTheDocument())
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'settings')
    await user.click(await screen.findByRole('button', { name: /project settings/i }))
    expect(useUIStore.getState().activeTabId).toBe(projectA.id)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('finds a command whatever the order of the words typed', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'variables open')
    await user.click(await screen.findByRole('button', { name: /open variables/i }))
    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
  })

  it('New request opens the quick-request tab', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'new request')
    await user.click(await screen.findByRole('button', { name: /new request/i }))
    expect(useUIStore.getState().activeTabId).toBe('scratchpad')
    expect(useUIStore.getState().pendingUrlBarFocusTabId).toBe('scratchpad')
  })

  it('New endpoint and New folder appear only with an editable project open, and bump their requests', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [projectA] })))
    renderPalette(true)
    expect(screen.queryByRole('button', { name: /new endpoint/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /new folder/i })).not.toBeInTheDocument()
    useUIStore.setState({ selectedProjectId: projectA.id })
    await user.click(await screen.findByRole('button', { name: /new endpoint/i }))
    expect(useUIStore.getState().newEndpointTrigger).toBe(1)
  })

  it('New folder asks the open project\'s tree to open its new-folder row', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [projectA] })))
    renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectA.id })
    await user.click(await screen.findByRole('button', { name: /new folder/i }))
    expect(useUIStore.getState().pendingNewFolderProjectId).toBe(projectA.id)
  })

  it('a view-only member is not offered New endpoint or New folder', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [{ ...projectA, my_can_edit: false }] })))
    renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectA.id })
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'new')
    await screen.findByRole('button', { name: /new request/i })
    expect(screen.queryByRole('button', { name: /new endpoint/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /new folder/i })).not.toBeInTheDocument()
    // Still there for the open project's other commands.
    await user.clear(screen.getByRole('textbox', { name: /search everywhere/i }))
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'settings')
    expect(await screen.findByRole('button', { name: /project settings/i })).toBeInTheDocument()
  })

  it('finds New request by a hidden word (scratchpad)', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'scratchpad')
    expect(await screen.findByRole('button', { name: /new request/i })).toBeInTheDocument()
  })

  it('Log out goes through the guarded logout the top bar passes in, and is absent without one', async () => {
    const user = userEvent.setup()
    const onLogout = vi.fn()
    const { rerender } = renderPalette(true)
    expect(screen.queryByRole('button', { name: /log out/i })).not.toBeInTheDocument()
    rerender(<CommandPalette open onOpenChange={vi.fn()} onLogout={onLogout} />)
    await user.click(await screen.findByRole('button', { name: /log out/i }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('ranks the open project\'s result first on a tie', async () => {
    const user = userEvent.setup()
    const one = { ...projectA, name: 'Orders one' }
    const two = { ...projectB, name: 'Orders two' }
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [one, two] })))
    renderPalette(true)
    useUIStore.setState({ selectedProjectId: two.id })
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'orders')
    await waitFor(() => expect(screen.getAllByRole('button', { name: /orders/i })).toHaveLength(2))
    expect(screen.getAllByRole('button', { name: /orders/i })[0]).toHaveTextContent('Orders two')
  })

  // Keeps existing behaviour (an exact name always won); guards the open-project bonus against outranking it.
  it('an exact name in another project outranks a longer name in the open project', async () => {
    const user = userEvent.setup()
    const exact = { ...projectA, name: 'Orders' }
    const open = { ...projectB, name: 'Orders hub' }
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [exact, open] })))
    renderPalette(true)
    useUIStore.setState({ selectedProjectId: open.id })
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'orders')
    await waitFor(() => expect(screen.getAllByRole('button', { name: /orders/i })).toHaveLength(2))
    expect(screen.getAllByRole('button', { name: /orders/i })[0]).toHaveTextContent(/^Orders\s*Project/)
  })

  it('selects a project result: opens its Settings tab', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), projectB.name)
    await user.click(await screen.findByRole('button', { name: new RegExp(projectB.name, 'i') }))

    expect(useUIStore.getState().selectedProjectId).toBe(projectB.id)
    expect(useUIStore.getState().activeTabId).toBe(projectB.id)
  })

  it('closes without recording a query when Escape is pressed in the input', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    const input = screen.getByRole('textbox', { name: /search everywhere/i })
    await user.type(input, 'widget')
    await user.type(input, '{Escape}')

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(useUIStore.getState().recentSearchQueries).toEqual([])
  })

  // ── Enter in Search everywhere (UX-url-enter-no-send / UX-palette-focus) ────────

  it('opens the first endpoint result with Enter when a query is typed', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
    )
    const { onOpenChange } = renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'widget')
    await screen.findByRole('button', { name: /widgets/i })
    await user.keyboard('{Enter}')

    expect(useUIStore.getState().activeTabId).toBe('ep-in-beta')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('shows the preselect marker on the first result row and moves focus into the list on ArrowDown', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
    )
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'widget')
    const row = await screen.findByRole('button', { name: /widgets/i })

    // The results container has the PRESELECT_FIRST_ROW class (marks first button when list lacks focus-within)
    const resultsContainer = row.parentElement
    expect(resultsContainer).toBeInTheDocument()
    expect(resultsContainer).toHaveClass(PRESELECT_FIRST_ROW)
    expect(resultsContainer?.firstElementChild).toBe(row)

    // ArrowDown moves focus into the list; the marker no longer applies (list has focus-within)
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(row)
  })

  it('describes the search box by the first result, aria-current marks that row, and the description follows the query', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], id: 'ep-widgets', project_id: projectB.id, path: '/widgets', name: null },
            { ...mockEndpoints[0], id: 'ep-gadgets', project_id: projectB.id, path: '/gadgets', name: null },
          ],
        }),
      ),
    )
    renderPalette(true)
    const input = screen.getByRole('textbox', { name: /search everywhere/i })
    expect(input).not.toHaveAttribute('aria-describedby')

    await user.type(input, 'widget')
    const row = await screen.findByRole('button', { name: /widgets/i })
    await waitFor(() => expect(input).toHaveAccessibleDescription('First result: /widgets. Press Enter to open.'))
    expect(row).toHaveAttribute('aria-current', 'true')

    // Same cached endpoint list, new query: the description names the new first result.
    await user.clear(input)
    await user.type(input, 'gadget')
    const gadgetsRow = await screen.findByRole('button', { name: /gadgets/i })
    await waitFor(() => expect(input).toHaveAccessibleDescription('First result: /gadgets. Press Enter to open.'))
    expect(gadgetsRow).toHaveAttribute('aria-current', 'true')

    // Clearing the box drops the description entirely.
    await user.clear(input)
    await waitFor(() => expect(input).not.toHaveAttribute('aria-describedby'))
    expect(input).toHaveAccessibleDescription('')
  })

  it('has no first-result description after the palette is closed with Escape and reopened', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
    )
    const { rerender } = renderPalette(true)
    const input = screen.getByRole('textbox', { name: /search everywhere/i })
    await user.type(input, 'widget')
    await waitFor(() => expect(input).toHaveAccessibleDescription('First result: /widgets. Press Enter to open.'))

    await user.keyboard('{Escape}')
    rerender(<CommandPalette open={false} onOpenChange={vi.fn()} />)
    rerender(<CommandPalette open onOpenChange={vi.fn()} />)

    const reopened = await screen.findByRole('textbox', { name: /search everywhere/i })
    expect(reopened).toHaveValue('')
    expect(reopened).not.toHaveAttribute('aria-describedby')
    expect(reopened).toHaveAccessibleDescription('')
  })

  it('does nothing on Enter with an empty search box', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    const initialTrigger = useUIStore.getState().sendActiveRequestTrigger

    await user.keyboard('{Enter}')

    expect(onOpenChange).not.toHaveBeenCalled()
    expect(useUIStore.getState().sendActiveRequestTrigger).toBe(initialTrigger)
  })

  it('activates an environment with Enter in Switch environment mode', async () => {
    const user = userEvent.setup()
    const production = { ...mockEnvironment, id: 'env-prod', project_id: projectB.id, name: 'Production' }
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment, production] })),
      http.post(`${API}/environments/${production.id}/activate`, () => HttpResponse.json({ data: { ...production, is_active: true } })),
    )
    renderPalette(true)
    useUIStore.setState({ selectedProjectId: projectB.id })
    await user.click(await screen.findByRole('button', { name: /switch environment/i }))

    const input = screen.getByRole('textbox', { name: 'Switch environment' })
    await user.type(input, 'prod')
    await user.keyboard('{Enter}')

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe(production.id))
  })

  it('sets pendingUrlBarFocusTabId when picking an endpoint result; does not set for a variable result', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
      http.get(`${API}/environments/${mockEnvironment.id}/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'var-1', environment_id: mockEnvironment.id, key: 'tenant_slug', value: 'acme', created_at: '', updated_at: '' }],
        }),
      ),
    )
    const { onOpenChange } = renderPalette(true)

    // Pick an endpoint result
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'widget')
    await user.click(await screen.findByRole('button', { name: /widgets/i }))
    expect(useUIStore.getState().pendingUrlBarFocusTabId).toBe('ep-in-beta')
    expect(onOpenChange).toHaveBeenCalledWith(false)

    // Reset for next test
    useUIStore.setState({ pendingUrlBarFocusTabId: null, openTabs: [], activeTabId: null, selectedProjectId: null })

    // Pick a variable result
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () => HttpResponse.json({ data: [] })),
    )
    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'tenant')
    await user.click(await screen.findByRole('button', { name: /tenant_slug/i }))
    expect(useUIStore.getState().pendingUrlBarFocusTabId).toBeNull()
  })
})

// ── One-shot URL bar focus (F5) ──────────────────────────────────────────────

describe('URLBar one-shot focus via pendingUrlBarFocusTabId', () => {
  const TAB_ID = 'focus-test-tab'

  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: '', headers: [], body: '' } },
      pendingUrlBarFocusTabId: null,
    })
  })

  it('focuses when its tabId matches pendingUrlBarFocusTabId', () => {
    renderWithProviders(<URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} />)
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    expect(input).not.toHaveFocus()

    act(() => {
      useUIStore.setState({ pendingUrlBarFocusTabId: TAB_ID })
    })

    expect(input).toHaveFocus()
  })

  it('takes the pending id when it focuses, so nothing is left pending', () => {
    renderWithProviders(<URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} />)

    act(() => {
      useUIStore.setState({ pendingUrlBarFocusTabId: TAB_ID })
    })

    expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveFocus()
    expect(useUIStore.getState().pendingUrlBarFocusTabId).toBeNull()
  })

  it('does not steal focus again when the same tab\'s bar is remounted after it took the id', () => {
    const first = renderWithProviders(<URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} />)
    act(() => {
      useUIStore.setState({ pendingUrlBarFocusTabId: TAB_ID })
    })
    expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveFocus()
    first.unmount()

    renderWithProviders(<URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} />)

    expect(screen.getByRole('combobox', { name: 'Request URL' })).not.toHaveFocus()
  })

  it('does not focus when pendingUrlBarFocusTabId matches a different tab', () => {
    renderWithProviders(<URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} />)
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    expect(input).not.toHaveFocus()

    act(() => {
      useUIStore.setState({ pendingUrlBarFocusTabId: 'different-tab-id' })
    })

    expect(input).not.toHaveFocus()
  })
})
