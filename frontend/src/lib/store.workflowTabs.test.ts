import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore, resetUIStore, clearSessionOnLogout, loadUIStoreForUser } from './store'

// Saved Workflow tabs come back after a reload, like endpoint tabs (UX-restore-workflow-tabs).
// A saved Workflow id is a ULID; an unsaved create tab carries a client-made dashed UUID.
const SAVED_WF_ID = '01HZ0000000000000000000000'
const TABS_KEY = 'postboy:open-tabs:__anonymous__'

describe('saved Workflow tab persistence across a reload', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('a saved Workflow tab is restored after the store reloads', async () => {
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'scenario', id: SAVED_WF_ID, endpointId: '', projectId: 'proj-1' })

    vi.resetModules()
    const { useUIStore: reloadedStore } = await import('./store')

    expect(reloadedStore.getState().openTabs.map((t) => t.id)).toEqual(['ep-1', SAVED_WF_ID])
    expect(reloadedStore.getState().activeTabId).toBe(SAVED_WF_ID)
  })

  it('a stored Workflow tab with a temp id is dropped on load', async () => {
    localStorage.setItem(
      TABS_KEY,
      JSON.stringify([
        { type: 'scenario', id: SAVED_WF_ID, endpointId: '', projectId: 'proj-1' },
        { type: 'scenario', id: crypto.randomUUID(), endpointId: '', projectId: 'proj-1' },
      ]),
    )

    vi.resetModules()
    const { useUIStore: reloadedStore } = await import('./store')

    expect(reloadedStore.getState().openTabs.map((t) => t.id)).toEqual([SAVED_WF_ID])
  })

  it('closing a restored Workflow tab stops it coming back', async () => {
    useUIStore.getState().openTab({ type: 'scenario', id: SAVED_WF_ID, endpointId: '', projectId: 'proj-1' })
    useUIStore.getState().closeTab(SAVED_WF_ID)

    vi.resetModules()
    const { useUIStore: reloadedStore } = await import('./store')

    expect(reloadedStore.getState().openTabs.map((t) => t.id)).not.toContain(SAVED_WF_ID)
  })

  it('a Workflow tab left on Run reopens on Run, one switched back to Edit reopens on Edit', async () => {
    const first = '01HZ0000000000000000000000'
    const second = '01HZ0000000000000000000001'
    useUIStore.getState().openTab({ type: 'scenario', id: first, endpointId: '', projectId: 'proj-1' })
    useUIStore.getState().openTab({ type: 'scenario', id: second, endpointId: '', projectId: 'proj-1' })
    useUIStore.getState().setScenarioTabViewMode(first, 'run')
    useUIStore.getState().setScenarioTabViewMode(second, 'run')
    useUIStore.getState().setScenarioTabViewMode(second, 'edit')

    vi.resetModules()
    const { useUIStore: reloadedStore } = await import('./store')

    expect(reloadedStore.getState().activeScenarioTabViewMode).toEqual({ [first]: 'run' })
  })

  it('each person gets their own Run or Edit view back', async () => {
    const id = '01HZ0000000000000000000002'
    loadUIStoreForUser('user-1')
    useUIStore.getState().setScenarioTabViewMode(id, 'run')
    clearSessionOnLogout()
    loadUIStoreForUser('user-2')
    expect(useUIStore.getState().activeScenarioTabViewMode[id]).toBeUndefined()
    loadUIStoreForUser('user-1')
    expect(useUIStore.getState().activeScenarioTabViewMode[id]).toBe('run')
  })
})