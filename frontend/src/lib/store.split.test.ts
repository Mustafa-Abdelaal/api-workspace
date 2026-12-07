import { beforeEach, describe, expect, it } from 'vitest'
import { resetUIStore, useUIStore, type WorkspaceTab } from './store'
import { readPersistedSplit } from './splitPanes'

function ep(id: string): WorkspaceTab {
  return { type: 'endpoint', id, endpointId: id, projectId: 'p1' }
}

const state = () => useUIStore.getState()

function openThree() {
  state().openTab(ep('a'))
  state().openTab(ep('b'))
  state().openTab(ep('c'))
}

describe('split view: the two-pane workspace', () => {
  beforeEach(() => resetUIStore())

  it('Split right puts the tab in a second pane and focuses it, each pane keeps its own active tab', () => {
    openThree()
    state().splitTab('c', 'right')
    const split = state().split
    expect(split?.direction).toBe('right')
    expect(split?.secondIds).toEqual(['c'])
    expect(split?.active).toEqual({ first: 'b', second: 'c' })
    expect(split?.focused).toBe('second')
    expect(state().activeTabId).toBe('c')
    // Focusing a tab of the first pane moves the focus; the second pane keeps its tab.
    state().setActiveTab('a')
    expect(state().split?.focused).toBe('first')
    expect(state().split?.active).toEqual({ first: 'a', second: 'c' })
  })

  it('Split down uses the stacked layout', () => {
    openThree()
    state().splitTab('a', 'down')
    expect(state().split?.direction).toBe('down')
    expect(state().split?.secondIds).toEqual(['a'])
  })

  it('a single open tab cannot be split', () => {
    state().openTab(ep('a'))
    state().splitTab('a', 'right')
    expect(state().split).toBeNull()
  })

  it('dragging a tab into the other pane moves it there and focuses it', () => {
    openThree()
    state().splitTab('c', 'right')
    state().moveTabToPane('a', 'second')
    expect(state().split?.secondIds).toEqual(['c', 'a'])
    expect(state().activeTabId).toBe('a')
    expect(state().split?.active.second).toBe('a')
    state().moveTabToPane('c', 'first')
    expect(state().split?.secondIds).toEqual(['a'])
    expect(state().split?.active.first).toBe('c')
  })

  it('closing the last tab of a pane removes the split', () => {
    openThree()
    state().splitTab('c', 'right')
    state().closeTab('c')
    expect(state().split).toBeNull()
    expect(state().openTabs.map((t) => t.id)).toEqual(['a', 'b'])
  })

  it('closing the focused tab picks the next tab from its own pane, not from the other one', () => {
    openThree()
    state().openTab(ep('d'))
    state().splitTab('b', 'right')
    state().moveTabToPane('d', 'second')
    state().setActiveTab('b')
    expect(state().split?.secondIds).toEqual(['b', 'd'])

    state().closeTab('b')
    expect(state().activeTabId).toBe('d')
    expect(state().split?.focused).toBe('second')

    // With the pane's last tab gone the split ends and the focus falls back to the other pane's tab.
    state().closeTab('d')
    expect(state().split).toBeNull()
    expect(state().activeTabId).toBe('c')
  })

  it('moving the last tab out of a pane removes the split too', () => {
    openThree()
    state().splitTab('c', 'right')
    state().moveTabToPane('c', 'first')
    expect(state().split).toBeNull()
  })

  it('a tab opened while the second pane has the focus joins that pane', () => {
    openThree()
    state().splitTab('c', 'right')
    state().openTab(ep('d'))
    expect(state().split?.secondIds).toEqual(['c', 'd'])
    expect(state().split?.active.second).toBe('d')
    state().setActiveTab('a')
    state().openTab(ep('e'))
    expect(state().split?.secondIds).toEqual(['c', 'd'])
    expect(state().split?.active.first).toBe('e')
  })

  it('the divider ratio is kept within 20% and 80%', () => {
    openThree()
    state().splitTab('c', 'right')
    state().setSplitRatio(0.65)
    expect(state().split?.ratio).toBe(0.65)
    state().setSplitRatio(0.05)
    expect(state().split?.ratio).toBe(0.2)
    state().setSplitRatio(2)
    expect(state().split?.ratio).toBe(0.8)
  })

  it('the split is remembered per browser like the open tabs', () => {
    openThree()
    state().splitTab('c', 'down')
    state().setSplitRatio(0.3)
    const restored = readPersistedSplit(null, state().openTabs, state().activeTabId)
    expect(restored?.direction).toBe('down')
    expect(restored?.ratio).toBe(0.3)
    expect(restored?.secondIds).toEqual(['c'])
    // Closing the split forgets it.
    state().closeTab('c')
    expect(readPersistedSplit(null, state().openTabs, state().activeTabId)).toBeNull()
  })

  it('a remembered split whose tabs are gone is dropped on restore', () => {
    openThree()
    state().splitTab('c', 'right')
    expect(readPersistedSplit(null, [ep('a'), ep('b')], 'a')).toBeNull()
  })

  it('with a split open, the same command moves a tab to the other pane', () => {
    openThree()
    state().splitTab('c', 'right')
    state().splitTab('a', 'down')
    expect(state().split?.direction).toBe('down')
    expect(state().split?.secondIds).toEqual(['c', 'a'])
  })
})
