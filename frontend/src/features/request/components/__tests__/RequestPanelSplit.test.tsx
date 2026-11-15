import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { RequestPanel } from '../RequestPanel'

// UX-run-view-editor-space: the editor gets the room until the first Send, then 50/50; a dragged divider wins.
const projectId = mockProjects[0].id
const ep = mockEndpoints[0]
const tab: WorkspaceTab = { type: 'endpoint', id: ep.id, endpointId: ep.id, projectId }
const SPLIT_KEY = 'postboy:request-response-split'

async function renderPanel() {
  renderWithProviders(<RequestPanel canEdit tab={tab} />)
  await screen.findByRole('combobox', { name: 'HTTP method' })
}

const requestPane = () => screen.getByRole('combobox', { name: 'HTTP method' }).closest('[class*="overflow-y-auto"]') as HTMLElement

describe('RequestPanel — request/response split', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    localStorage.removeItem(SPLIT_KEY)
    useUIStore.setState({
      requestDrafts: { [ep.id]: { method: 'GET', url: 'https://example.com/x', headers: [], body: '' } },
      queryParamDrafts: { [ep.id]: [] },
      activeSubTab: { [ep.id]: 'params' },
    })
  })

  it('shows a thin response row and gives the editor the room before the first Send', async () => {
    await renderPanel()
    expect(screen.getByText('Response · nothing sent yet')).toBeInTheDocument()
    expect(requestPane().style.minHeight).toBe('180px')
    expect(requestPane().style.height).toBe('')
    // The empty state stays mounted (only hidden), so its tests and screen readers keep working.
    expect(screen.getByText('No response yet')).toBeInTheDocument()
    expect(screen.getByText('No response yet').closest('.hidden')).not.toBeNull()
  })

  it('flips to an even split once a response exists', async () => {
    await renderPanel()
    act(() => useExecutionStore.getState().setSuccess(ep.id, { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 5 }))
    expect(screen.queryByText(/nothing sent yet/)).not.toBeInTheDocument()
    expect(requestPane().style.flexGrow).toBe('1')
    // The response viewer's wrapper is no longer collapsed (hidden) once there is a response.
    expect(screen.getByLabelText('Response status code').closest('.hidden')).toBeNull()
  })

  it('treats a running Send as sent', async () => {
    await renderPanel()
    act(() => useExecutionStore.getState().setLoading(ep.id))
    expect(screen.queryByText(/nothing sent yet/)).not.toBeInTheDocument()
  })

  it('keeps a dragged height before the first Send, and a double-click clears it', async () => {
    useUIStore.setState({ requestResponseSplit: 420 })
    await renderPanel()
    expect(requestPane().style.height).toBe('420px')
    expect(screen.queryByText(/nothing sent yet/)).not.toBeInTheDocument()

    fireEvent.doubleClick(screen.getByTitle('Drag to resize · Double-click to reset'))
    expect(useUIStore.getState().requestResponseSplit).toBeNull()
    expect(localStorage.getItem(SPLIT_KEY)).toBeNull()
    expect(screen.getByText('Response · nothing sent yet')).toBeInTheDocument()
  })
})
