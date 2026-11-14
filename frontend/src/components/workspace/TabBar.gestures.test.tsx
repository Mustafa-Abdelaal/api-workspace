import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, type WorkspaceTab } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { TabBar } from './TabBar'

const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0]
const ep2 = mockEndpoints[1]

function tab(endpoint: typeof ep1): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}

function renderTabBarWithCache(tabs: WorkspaceTab[] = [tab(ep1), tab(ep2)], activeTabId = ep1.id) {
  useUIStore.setState({ openTabs: tabs, activeTabId })
  const rendered = renderWithProviders(<TabBar />)
  rendered.queryClient.setQueryData(endpointListQueryKey(projectId), mockEndpoints)
  rendered.rerender(<TabBar />)
  return rendered
}

function middleClick(el: HTMLElement, button = 1) {
  fireEvent(el, new MouseEvent('auxclick', { bubbles: true, cancelable: true, button }))
}

describe('TabBar gestures: middle-click, reopen closed, preview', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null, requestDrafts: {}, saveStatus: {}, recentlyClosed: [] })
    resetExecutionStore()
  })

  it('middle-click closes a clean tab', () => {
    renderTabBarWithCache()
    middleClick(screen.getAllByRole('tab')[1])
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([ep1.id])
  })

  it('middle-click on a tab with unsaved changes asks before closing', async () => {
    useUIStore.setState({ saveStatus: { [ep2.id]: 'unsaved' } })
    renderTabBarWithCache()
    middleClick(screen.getAllByRole('tab')[1])
    expect(await screen.findByRole('button', { name: 'Discard changes' })).toBeInTheDocument()
    expect(useUIStore.getState().openTabs).toHaveLength(2)
  })

  it('a right-button aux event does not close the tab', () => {
    renderTabBarWithCache()
    middleClick(screen.getAllByRole('tab')[1], 2)
    expect(useUIStore.getState().openTabs).toHaveLength(2)
  })

  it('"Reopen Closed Tab" in the context menu is disabled when nothing was closed', async () => {
    renderTabBarWithCache()
    fireEvent.contextMenu(screen.getAllByRole('tab')[0])
    const item = await screen.findByRole('menuitem', { name: 'Reopen Closed Tab' })
    expect(item).toHaveAttribute('aria-disabled', 'true')
  })

  it('"Reopen Closed Tab" brings back the tab that was just closed', async () => {
    renderTabBarWithCache()
    act(() => useUIStore.getState().closeTab(ep2.id))
    fireEvent.contextMenu(screen.getAllByRole('tab')[0])
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: 'Reopen Closed Tab' }))
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([ep1.id, ep2.id])
  })

  it('a preview tab label is italic, a pinned one is not', () => {
    renderTabBarWithCache([{ ...tab(ep1), preview: true }, tab(ep2)])
    const [previewTab, pinnedTab] = screen.getAllByRole('tab')
    expect(within(previewTab).getByText(ep1.name || ep1.path)).toHaveClass('italic')
    expect(within(pinnedTab).getByText(ep2.name || ep2.path)).not.toHaveClass('italic')
  })

  it('double-clicking a preview tab pins it', async () => {
    renderTabBarWithCache([{ ...tab(ep1), preview: true }, tab(ep2)])
    await userEvent.setup().dblClick(screen.getAllByRole('tab')[0])
    expect(useUIStore.getState().openTabs[0].preview).toBe(false)
  })

  it('"Keep Open" in the context menu pins a preview tab and is absent for a kept one', async () => {
    renderTabBarWithCache([{ ...tab(ep1), preview: true }, tab(ep2)])
    fireEvent.contextMenu(screen.getAllByRole('tab')[1])
    await screen.findByRole('menuitem', { name: 'Close' })
    expect(screen.queryByRole('menuitem', { name: 'Keep Open' })).not.toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    fireEvent.contextMenu(screen.getAllByRole('tab')[0])
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: 'Keep Open' }))
    expect(useUIStore.getState().openTabs[0].preview).toBe(false)
  })

  it('a preview tab says so to a screen reader', () => {
    renderTabBarWithCache([{ ...tab(ep1), preview: true }, tab(ep2)])
    const [previewTab, pinnedTab] = screen.getAllByRole('tab')
    expect(previewTab).toHaveTextContent(/, preview/)
    expect(pinnedTab).not.toHaveTextContent(/preview/)
  })

  it('"Move Right" reorders a tab without dragging, and "Move Left" is disabled at the start', async () => {
    renderTabBarWithCache()
    fireEvent.contextMenu(screen.getAllByRole('tab')[0])
    expect(await screen.findByRole('menuitem', { name: 'Move Left' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.setup().click(screen.getByRole('menuitem', { name: 'Move Right' }))
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([ep2.id, ep1.id])
  })
})
