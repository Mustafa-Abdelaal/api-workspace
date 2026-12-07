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

  it('full screen keeps both panes and the divider, without their tab strips', async () => {
    useUIStore.getState().splitTab(ep2.id, 'right')
    useUIStore.getState().setResponseFullScreen(ep2.id, true)
    renderPanes(true)
    expect(screen.getByRole('region', { name: 'left pane' })).toBeVisible()
    expect(screen.getByRole('region', { name: 'right pane' })).toBeVisible()
    expect(screen.getByRole('separator', { name: 'Resize panes' })).toBeVisible()
    expect(screen.queryByRole('tablist', { name: 'Open endpoints, left pane' })).not.toBeInTheDocument()
    // The pane that did not ask for it shows its response full screen too.
    await waitFor(() => expect(screen.getAllByRole('region', { name: 'Response full screen' })).toHaveLength(2))
  })

  it('leaving full screen from either pane leaves it in both', () => {
    useUIStore.getState().splitTab(ep2.id, 'right')
    useUIStore.setState({ responseFullScreen: { [ep1.id]: true, [ep2.id]: true } })
    useUIStore.getState().setResponseFullScreen(ep2.id, false)
    expect(useUIStore.getState().responseFullScreen).toEqual({})
  })

  it('one Esc leaves full screen once, with the focus staying in the focused pane', async () => {
    const user = userEvent.setup()
    useUIStore.getState().splitTab(ep2.id, 'right')
    // Focus the left pane: its effects run first, so an ungated right pane would act last and be seen.
    useUIStore.getState().setActiveTab(ep1.id)
    useUIStore.setState({ responseSideMenuOpen: false })
    renderPanes()
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^full screen/i })).toHaveLength(2))
    act(() => useUIStore.getState().setResponseFullScreen(ep1.id, true))
    const left = screen.getByRole('region', { name: 'left pane' })
    // Entering moved the focus into the focused pane's response, not the other one's.
    await waitFor(() => expect(left).toContainElement(document.activeElement as HTMLElement))
    await user.keyboard('{Escape}')
    expect(useUIStore.getState().responseFullScreen).toEqual({})
    await waitFor(() => expect(document.activeElement?.tagName).toBe('BUTTON'))
    expect(document.activeElement).toHaveAccessibleName(/full screen/i)
    expect(left).toContainElement(document.activeElement as HTMLElement)

    // Side by side the side menu lies over its pane: the first Esc closes it, the next leaves.
    act(() => {
      useUIStore.getState().setResponseSideMenuOpen(true)
      useUIStore.getState().setResponseFullScreen(ep1.id, true)
    })
    await user.keyboard('{Escape}')
    expect(useUIStore.getState().responseSideMenuOpen).toBe(false)
    expect(useUIStore.getState().responseFullScreen[ep1.id]).toBe(true)
    await user.keyboard('{Escape}')
    expect(useUIStore.getState().responseFullScreen).toEqual({})
  })

  it('stacked panes keep the side menu beside the response, so one Esc leaves full screen', async () => {
    const user = userEvent.setup()
    useUIStore.getState().splitTab(ep2.id, 'down')
    renderPanes()
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^full screen/i })).toHaveLength(2))
    act(() => useUIStore.getState().setResponseFullScreen(ep2.id, true))
    await user.keyboard('{Escape}')
    expect(useUIStore.getState().responseFullScreen).toEqual({})
    expect(useUIStore.getState().responseSideMenuOpen).toBe(true)
  })

  it('closing the second pane\'s only tab goes back to one pane', () => {
    useUIStore.getState().splitTab(ep2.id, 'right')
    renderPanes()
    act(() => useUIStore.getState().closeTab(ep2.id))
    expect(screen.queryByRole('separator', { name: 'Resize panes' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('tablist', { name: 'Open endpoints' })).toHaveLength(1)
  })
})
