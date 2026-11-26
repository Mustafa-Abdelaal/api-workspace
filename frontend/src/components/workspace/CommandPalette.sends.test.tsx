import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore, type RecentSend } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { CommandPalette } from './CommandPalette'

const API = 'http://localhost:8000/api'
const [projectA] = mockProjects

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const send: RecentSend = {
  id: 'hist-1',
  endpointId: 'ep-sent',
  projectId: projectA.id,
  method: 'POST',
  name: 'Create widget',
  url: 'https://api.example.com/widgets',
  status: 201,
  sentAt: new Date().toISOString(),
  environmentName: 'Staging',
}

function renderPalette(open = true) {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  useUIStore.setState({
    openTabs: [],
    activeTabId: null,
    requestDrafts: {},
    theme: 'dark',
    shortcutsDialogTrigger: 0,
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

describe('CommandPalette — finding a recent send by a typed query', () => {
  beforeEach(() => {
    resetUIStore()
    vi.clearAllMocks()
  })

  it('loads a send matched by URL into Run and records the typed query', async () => {
    server.use(http.get(`${API}/projects/${projectA.id}/default-headers`, () => HttpResponse.json({ data: [] })))
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette(true)
    act(() => useUIStore.setState({ recentSends: [send] }))

    await user.type(screen.getByRole('textbox', { name: /search everywhere/i }), 'widgets')
    const row = await screen.findByRole('button', { name: 'Load into Run: POST Create widget' })
    expect(row).toHaveAttribute('title', expect.stringContaining('widgets'))
    await user.click(row)

    expect(useUIStore.getState().selectedProjectId).toBe(projectA.id)
    expect(useUIStore.getState().activeTabId).toBe(send.endpointId)
    expect(useUIStore.getState().pendingSendLoad).toEqual({ entryId: send.id, endpointId: send.endpointId })
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(useUIStore.getState().recentSearchQueries).toEqual(['widgets'])
  })
})
