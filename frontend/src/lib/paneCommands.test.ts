import { beforeEach, describe, expect, it, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { resetUIStore, useUIStore, type WorkspaceTab } from '@/lib/store'
import { focusOtherPane, splitActiveTab } from './paneCommands'

function tab(id: string): WorkspaceTab {
  return { type: 'endpoint', id, endpointId: id, projectId: 'p1' }
}

describe('paneCommands', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({ openTabs: [tab('a'), tab('b'), tab('c')], activeTabId: 'b' })
  })

  it.each(['right', 'down'] as const)('splits the active tab off to the %s', (direction) => {
    splitActiveTab(direction)
    const { split, activeTabId } = useUIStore.getState()
    expect(split).toMatchObject({ direction, secondIds: ['b'], focused: 'second' })
    expect(activeTabId).toBe('b')
  })

  it('moves the tab to the other pane when already split, keeping the layout', () => {
    splitActiveTab('right')
    useUIStore.getState().setActiveTab('a')
    splitActiveTab('down')
    expect(useUIStore.getState().split).toMatchObject({ direction: 'right', secondIds: ['b', 'a'], focused: 'second' })
  })

  it('says it needs two tabs when only one is open', () => {
    const info = vi.spyOn(toast, 'info').mockImplementation(() => 'id')
    useUIStore.setState({ openTabs: [tab('a')], activeTabId: 'a' })
    splitActiveTab('right')
    expect(info).toHaveBeenCalledWith('Needs two tabs')
    expect(useUIStore.getState().split).toBeNull()
    info.mockRestore()
  })

  it('focuses the other pane, both its active tab and its element, and back again', async () => {
    splitActiveTab('right')
    const panes = (['first', 'second'] as const).map((id) => {
      const el = document.createElement('section')
      el.dataset.pane = id
      el.tabIndex = -1
      document.body.append(el)
      return el
    })
    focusOtherPane()
    expect(useUIStore.getState().activeTabId).toBe('c')
    await waitFor(() => expect(document.activeElement).toBe(panes[0]))
    focusOtherPane()
    expect(useUIStore.getState().activeTabId).toBe('b')
    await waitFor(() => expect(document.activeElement).toBe(panes[1]))
    panes.forEach((el) => el.remove())
  })

  it('does nothing without a split', () => {
    focusOtherPane()
    expect(useUIStore.getState().activeTabId).toBe('b')
  })
})
