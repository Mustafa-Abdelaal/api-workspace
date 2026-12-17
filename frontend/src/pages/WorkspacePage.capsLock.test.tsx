import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, setChosenNoEnvironment } from '@/lib/store'
import { mockUser, mockProjects, mockEndpoints } from '@/test/handlers'
import { WorkspacePage } from './WorkspacePage'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const endpointId = mockEndpoints[0].id

// With Caps Lock on, the browser sends the letter in the other case: upper-case
// without Shift, lower-case with it. `fireEvent` returns false when the shortcut
// called preventDefault, so the browser's own action does not run.
describe('WorkspacePage — letter shortcuts with Caps Lock on', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: endpointId, endpointId, projectId }],
      activeTabId: endpointId,
      requestDrafts: { [endpointId]: { method: 'POST', url: '/x', headers: [], body: '{"a":1}' } },
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  async function renderWorkspace() {
    const view = renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'Request URL' })
    return view
  }

  it('Ctrl+K searches the sidebar and Ctrl+Shift+K opens Search everywhere', async () => {
    await renderWorkspace()

    expect(fireEvent.keyDown(document, { key: 'K', ctrlKey: true })).toBe(false)
    expect(useUIStore.getState().sidebarSearchTrigger).toBe(1)
    expect(useUIStore.getState().commandPaletteTrigger).toBe(0)

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true, shiftKey: true })
    expect(useUIStore.getState().commandPaletteTrigger).toBe(1)
    expect(useUIStore.getState().sidebarSearchTrigger).toBe(1)
  })

  it('Ctrl+L and Cmd+O work, and the browser action is prevented', async () => {
    await renderWorkspace()

    expect(fireEvent.keyDown(document, { key: 'L', ctrlKey: true })).toBe(false)
    expect(useUIStore.getState().urlBarFocusTrigger).toBe(1)

    expect(fireEvent.keyDown(document, { key: 'O', metaKey: true })).toBe(false)
    expect(useUIStore.getState().importEntrypointTrigger).toBe(1)
  })

  it('Ctrl+Shift+S, R and V still reach Workflows, run and Variables', async () => {
    await renderWorkspace()
    const panelOpen = useUIStore.getState().globalVariablesPanelOpen

    fireEvent.keyDown(document, { key: 's', ctrlKey: true, shiftKey: true })
    expect(useUIStore.getState().scenarioPanelTrigger).toBe(1)

    fireEvent.keyDown(document, { key: 'r', ctrlKey: true, shiftKey: true })
    expect(useUIStore.getState().runActiveScenarioSuiteTrigger).toBe(1)

    fireEvent.keyDown(document, { key: 'v', ctrlKey: true, shiftKey: true })
    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(!panelOpen)
  })

  it('Ctrl+Shift+F formats the JSON body', async () => {
    await renderWorkspace()

    fireEvent.keyDown(document, { key: 'f', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().requestDrafts[endpointId].body).toBe(JSON.stringify({ a: 1 }, null, 2))
  })

  it('Ctrl+Shift+E moves to the next environment', async () => {
    setChosenNoEnvironment(projectId, true)
    const environment = { project_id: projectId, name: 'Local', is_active: false, created_at: '', updated_at: '' }
    server.use(
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ ...environment, id: 'env-1' }] }),
      ),
      http.post(`${API}/environments/:envId/activate`, () =>
        HttpResponse.json({ data: { ...environment, id: 'env-1', is_active: true } }),
      ),
    )
    const { queryClient } = await renderWorkspace()
    await waitFor(() => expect(queryClient.getQueryData(['environments', projectId])).toBeDefined())

    fireEvent.keyDown(document, { key: 'e', ctrlKey: true, shiftKey: true })

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-1'))
    await waitFor(() => expect(queryClient.isMutating()).toBe(0))
    setChosenNoEnvironment(projectId, false)
  })

  it('Ctrl+Shift+U opens the cURL import dialog', async () => {
    await renderWorkspace()

    expect(fireEvent.keyDown(document, { key: 'u', ctrlKey: true, shiftKey: true })).toBe(false)

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})
