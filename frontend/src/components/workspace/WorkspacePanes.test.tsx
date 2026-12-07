import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore, type WorkspaceTab } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { WorkspacePanes } from './WorkspacePanes'

const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0]
const ep2 = mockEndpoints[1]

function tab(endpoint: typeof ep1): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}

function renderPanes(fullScreen = false) {
  const ui = <WorkspacePanes fullScreen={fullScreen} />
  const rendered = renderWithProviders(ui)
  rendered.queryClient.setQueryData(endpointListQueryKey(projectId), mockEndpoints)
  rendered.rerender(ui)
  return rendered
}

describe('WorkspacePanes', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    useUIStore.setState({ openTabs: [tab(ep1), tab(ep2)], activeTabId: ep1.id })
  })

  it('shows one strip and no divider while the workspace is not split', () => {
    renderPanes()
    expect(screen.getAllByRole('tablist', { name: 'Open endpoints' })).toHaveLength(1)
    expect(screen.queryByRole('separator', { name: 'Resize panes' })).not.toBeInTheDocument()
  })

  it('shows two panes, each with its own strip, once the workspace is split', () => {
    useUIStore.getState().splitTab(ep2.id, 'right')
    renderPanes()
    const left = screen.getByRole('region', { name: 'left pane' })
    const right = screen.getByRole('region', { name: 'right pane' })
    expect(within(left).getByRole('tablist', { name: 'Open endpoints, left pane' })).toBeInTheDocument()
    expect(within(right).getByRole('tablist', { name: 'Open endpoints, right pane' })).toBeInTheDocument()
    expect(screen.getByRole('separator', { name: 'Resize panes' })).toHaveAttribute('aria-orientation', 'vertical')
  })

  it('Split down stacks the panes with a horizontal divider', () => {
    useUIStore.getState().splitTab(ep2.id, 'down')
    renderPanes()
    expect(screen.getByRole('region', { name: 'top pane' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'bottom pane' })).toBeInTheDocument()
    expect(screen.getByRole('separator', { name: 'Resize panes' })).toHaveAttribute('aria-orientation', 'horizontal')
  })

  it('the divider resizes with the arrow keys and resets on double-click', () => {
    useUIStore.getState().splitTab(ep2.id, 'right')
    renderPanes()
    const divider = screen.getByRole('separator', { name: 'Resize panes' })
    fireEvent.keyDown(divider, { key: 'ArrowRight' })
    expect(useUIStore.getState().split?.ratio).toBeCloseTo(0.55)
    fireEvent.keyDown(divider, { key: 'Home' })
    expect(useUIStore.getState().split?.ratio).toBe(0.2)
    fireEvent.doubleClick(divider)
    expect(useUIStore.getState().split?.ratio).toBe(0.5)
  })

  it('clicking into a pane focuses its own active tab', () => {
    useUIStore.getState().splitTab(ep2.id, 'right')
    renderPanes()
    expect(useUIStore.getState().activeTabId).toBe(ep2.id)
    fireEvent.pointerDown(screen.getByRole('region', { name: 'left pane' }))
    expect(useUIStore.getState().activeTabId).toBe(ep1.id)
    expect(useUIStore.getState().split?.focused).toBe('first')
  })

  it('a page-wide shortcut acts on the focused pane\'s request only, not on both panes', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    useUIStore.getState().splitTab(ep2.id, 'right')
    renderPanes()
    await waitFor(() => {
      expect(useUIStore.getState().requestDrafts[ep1.id]).toBeDefined()
      expect(useUIStore.getState().requestDrafts[ep2.id]).toBeDefined()
    })

    // The right pane holds the focus: Ctrl+Shift+C copies its request once.
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0][0]).toContain(ep2.path)

    // Clicking the left pane moves the shortcut with it.
    fireEvent.pointerDown(screen.getByRole('region', { name: 'left pane' }))
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2))
    expect(writeText.mock.calls[1][0]).toContain(ep1.path)
    writeText.mockRestore()
  })

  it('a Scratchpad in the other pane does not answer a shortcut aimed at the focused pane', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    useUIStore.setState({
      openTabs: [tab(ep1), { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId: '' }],
      activeTabId: ep1.id,
    })
    useUIStore.getState().splitTab('scratchpad', 'right')
    renderPanes()
    await waitFor(() => {
      expect(useUIStore.getState().requestDrafts[ep1.id]).toBeDefined()
      expect(useUIStore.getState().requestDrafts.scratchpad).toBeDefined()
    })

    // The left pane (the endpoint) holds the focus: the Scratchpad beside it stays silent.
    fireEvent.pointerDown(screen.getByRole('region', { name: 'left pane' }))
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0][0]).toContain(ep1.path)
    writeText.mockRestore()
  })

  it('closing the second pane\'s only tab goes back to one pane', () => {
    useUIStore.getState().splitTab(ep2.id, 'right')
    renderPanes()
    act(() => useUIStore.getState().closeTab(ep2.id))
    expect(screen.queryByRole('separator', { name: 'Resize panes' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('tablist', { name: 'Open endpoints' })).toHaveLength(1)
  })
})
