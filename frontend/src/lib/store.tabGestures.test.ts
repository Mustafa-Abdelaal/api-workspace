import { beforeEach, describe, expect, it } from 'vitest'
import { RECENTLY_CLOSED_CAP, resetUIStore, useUIStore, type WorkspaceTab } from './store'

function ep(id: string): WorkspaceTab {
  return { type: 'endpoint', id, endpointId: id, projectId: 'p1' }
}

const ids = () => useUIStore.getState().openTabs.map((t) => t.id)

describe('tab gestures: preview, pin, reorder, reopen closed', () => {
  beforeEach(() => resetUIStore())

  it('a preview open replaces the existing preview tab in place', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openPreviewTab(ep('b'))
    s.openTab(ep('c'))
    s.openPreviewTab(ep('d'))
    expect(ids()).toEqual(['a', 'd', 'c'])
    expect(useUIStore.getState().openTabs[1].preview).toBe(true)
    expect(useUIStore.getState().activeTabId).toBe('d')
  })

  it('previewing an endpoint that already has a tab just focuses it', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.openPreviewTab(ep('a'))
    expect(ids()).toEqual(['a', 'b'])
    expect(useUIStore.getState().activeTabId).toBe('a')
    expect(useUIStore.getState().openTabs[0].preview).toBeUndefined()
  })

  it('pinning a preview stops the next preview from replacing it', () => {
    const s = useUIStore.getState()
    s.openPreviewTab(ep('a'))
    s.pinTab('a')
    s.openPreviewTab(ep('b'))
    expect(ids()).toEqual(['a', 'b'])
    expect(useUIStore.getState().openTabs[0].preview).toBe(false)
  })

  it('an edit (unsaved status) pins a preview tab', () => {
    const s = useUIStore.getState()
    s.openPreviewTab(ep('a'))
    s.setSaveStatus('a', 'unsaved')
    s.openPreviewTab(ep('b'))
    expect(ids()).toEqual(['a', 'b'])
  })

  it('reorderTabs moves a tab to the target position and pins it', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.openPreviewTab(ep('c'))
    s.reorderTabs('c', 'a')
    expect(ids()).toEqual(['c', 'a', 'b'])
    expect(useUIStore.getState().openTabs[0].preview).toBe(false)
    s.reorderTabs('c', 'b')
    expect(ids()).toEqual(['a', 'b', 'c'])
  })

  it('close then reopen restores the old index and activates the tab', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.openTab(ep('c'))
    s.closeTab('b')
    expect(ids()).toEqual(['a', 'c'])
    useUIStore.getState().reopenClosedTab()
    expect(ids()).toEqual(['a', 'b', 'c'])
    expect(useUIStore.getState().activeTabId).toBe('b')
    expect(useUIStore.getState().recentlyClosed).toHaveLength(0)
  })

  it('reopens at the end when the strip is now shorter', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.openTab(ep('c'))
    s.closeTab('c')
    s.closeTab('a')
    s.closeTab('b')
    useUIStore.getState().reopenClosedTab()
    expect(ids()).toEqual(['b'])
    useUIStore.getState().reopenClosedTab()
    // 'a' was at index 0 and goes back there; the stack pops newest first.
    expect(ids()).toEqual(['a', 'b'])
    useUIStore.getState().reopenClosedTab()
    // 'c' was at index 2, past the shorter strip's end, so it lands last.
    expect(ids()).toEqual(['a', 'b', 'c'])
  })

  it('the stack is capped at 10 and reopens newest first', () => {
    const s = useUIStore.getState()
    for (let i = 0; i < 12; i++) s.openTab(ep(`t${i}`))
    for (let i = 0; i < 12; i++) useUIStore.getState().closeTab(`t${i}`)
    expect(useUIStore.getState().recentlyClosed).toHaveLength(RECENTLY_CLOSED_CAP)
    useUIStore.getState().reopenClosedTab()
    expect(ids()).toEqual(['t11'])
  })

  it('a closed tab whose endpoint was deleted is not reopened', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.closeTab('a')
    useUIStore.getState().closeEndpointTabs('b')
    useUIStore.getState().reopenClosedTab()
    expect(ids()).toEqual(['a'])
  })

  it('closing a whole project does not feed the reopen stack', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.clearProjectTabs('p1')
    expect(useUIStore.getState().recentlyClosed).toHaveLength(0)
  })

  it('pruning tabs of a removed project neither feeds nor keeps the reopen stack', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.closeTab('b')
    s.reconcileTabsWithProjects(['other'])
    expect(useUIStore.getState().openTabs).toEqual([])
    expect(useUIStore.getState().recentlyClosed).toHaveLength(0)
  })

  it('closeTab with remember: false (a deleted example, a pruned or swapped tab) adds nothing to the list', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.closeTab('b', { remember: false })
    expect(useUIStore.getState().recentlyClosed).toEqual([])
    s.reopenClosedTab()
    expect(ids()).toEqual(['a'])
  })

  it('an app-driven close also drops an earlier entry for the same tab, so nothing stale is reopened', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.closeTab('b')
    s.openTab(ep('b'))
    s.closeTab('b', { remember: false })
    expect(useUIStore.getState().recentlyClosed).toEqual([])
  })

  it('closing a deleted endpoint’s tabs never lets one be reopened', () => {
    const s = useUIStore.getState()
    s.openTab(ep('a'))
    s.openTab({ type: 'example', id: 'ex1', endpointId: 'a', exampleId: 'x', projectId: 'p1' } as WorkspaceTab)
    s.closeEndpointTabs('a')
    expect(useUIStore.getState().recentlyClosed).toEqual([])
  })

  it('with Preview tabs off, a sidebar open keeps a normal tab', () => {
    const s = useUIStore.getState()
    s.setPreviewTabs(false)
    s.openPreviewTab(ep('a'))
    s.openPreviewTab(ep('b'))
    expect(ids()).toEqual(['a', 'b'])
    expect(useUIStore.getState().openTabs.some((t) => t.preview === true)).toBe(false)
    expect(useUIStore.getState().activeTabId).toBe('b')
  })

  it('with Preview tabs off, previewing an already open endpoint focuses it without a duplicate', () => {
    const s = useUIStore.getState()
    s.setPreviewTabs(false)
    s.openTab(ep('a'))
    s.openTab(ep('b'))
    s.openPreviewTab(ep('a'))
    expect(ids()).toEqual(['a', 'b'])
    expect(useUIStore.getState().activeTabId).toBe('a')
    expect(useUIStore.getState().openTabs.some((t) => t.preview === true)).toBe(false)
  })
})
