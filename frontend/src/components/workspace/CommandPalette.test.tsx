import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser, mockProjects, mockEndpoints, mockResources, mockScenarioSuites } from '@/test/handlers'
import { CommandPalette } from './CommandPalette'

const API = 'http://localhost:8000/api'
const [projectA, projectB] = mockProjects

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
    recentSearchQueries: [],
    selectedProjectId: null,
    activeEnvironmentId: null,
    fieldManagerResourceId: null,
    activeScenarioSuiteId: null,
    openScenarioSuiteTrigger: 0,
    isCreatingProject: false,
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
    await waitFor(() => expect(screen.getByRole('textbox', { name: /command palette search/i })).toHaveFocus())
  })

  it('shows a hint when the query is empty and there are no recent searches', () => {
    renderPalette(true)
    expect(screen.getByText(/search endpoints, resources, workflows, environments, and projects/i)).toBeInTheDocument()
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
    expect(screen.getByRole('textbox', { name: /command palette search/i })).toHaveValue(projectB.name)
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
    await user.type(screen.getByRole('textbox', { name: /command palette search/i }), 'widget')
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
    await user.type(screen.getByRole('textbox', { name: /command palette search/i }), 'UserResource')
    await user.click(await screen.findByRole('button', { name: /UserResource/i }))

    expect(useUIStore.getState().selectedProjectId).toBe(projectA.id)
    expect(useUIStore.getState().fieldManagerResourceId).toBe(mockResources[0].id)
  })

  it('selects a workflow result: opens its run/view dialog', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects/${projectA.id}/scenario-suites`, () => HttpResponse.json({ data: mockScenarioSuites })))
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /command palette search/i }), 'Coupon Race')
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
    await user.type(screen.getByRole('textbox', { name: /command palette search/i }), 'Staging')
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
    await user.type(screen.getByRole('textbox', { name: /command palette search/i }), 'Staging')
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
    await user.type(screen.getByRole('textbox', { name: /command palette search/i }), 'Staging')
    await user.click(await screen.findByRole('button', { name: /Staging/i }))

    await waitFor(() => expect(activateCalled).toBe(true))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Failed to activate environment'))
    expect(useUIStore.getState().activeEnvironmentId).toBe(mockEnvironment.id)
  })

  it('selects the "Toggle theme" action: toggles the theme and closes', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /command palette search/i }), 'theme')
    await user.click(await screen.findByRole('button', { name: /toggle theme/i }))

    expect(useUIStore.getState().theme).toBe('light')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('selects a project result: opens its Settings tab', async () => {
    const user = userEvent.setup()
    renderPalette(true)
    await user.type(screen.getByRole('textbox', { name: /command palette search/i }), projectB.name)
    await user.click(await screen.findByRole('button', { name: new RegExp(projectB.name, 'i') }))

    expect(useUIStore.getState().selectedProjectId).toBe(projectB.id)
    expect(useUIStore.getState().activeTabId).toBe(projectB.id)
  })

  it('closes without recording a query when Escape is pressed in the input', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    const input = screen.getByRole('textbox', { name: /command palette search/i })
    await user.type(input, 'widget')
    await user.type(input, '{Escape}')

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(useUIStore.getState().recentSearchQueries).toEqual([])
  })
})
