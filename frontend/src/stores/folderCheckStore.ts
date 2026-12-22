import { create } from 'zustand'
import { useUIStore } from '@/lib/store'
import type { FolderCheckResult } from '@/lib/folderCheck'

export interface FolderCheckRun {
  /** `requested`: waiting for the tab to start it. */
  status: 'requested' | 'running' | 'stopped' | 'done'
  total: number
  results: FolderCheckResult[]
  environmentName: string | null
  /** When the run started, ISO string. */
  startedAt: string | null
}

const REQUESTED: FolderCheckRun = { status: 'requested', total: 0, results: [], environmentName: null, startedAt: null }

/** The send loop of each tab's run, so Stop, a rerun and closing the tab can reach it. */
const controllers = new Map<string, AbortController>()

interface FolderCheckState {
  /** By tab id. In memory only: results are never stored. */
  runs: Record<string, FolderCheckRun>
  /** Ask for a (new) run; one already going is aborted. */
  request: (tabId: string) => void
  /** Marks the run as going and returns the controller that owns it. */
  begin: (tabId: string, total: number, environmentName: string | null) => AbortController
  /** Both are ignored once `controller` no longer owns the tab's run. */
  addResult: (tabId: string, controller: AbortController, result: FolderCheckResult) => void
  finish: (tabId: string, controller: AbortController) => void
  stop: (tabId: string) => void
  discard: (tabId: string) => void
}

export const useFolderCheckStore = create<FolderCheckState>((set, get) => {
  const abort = (tabId: string) => {
    controllers.get(tabId)?.abort()
    controllers.delete(tabId)
  }
  const patch = (tabId: string, change: (run: FolderCheckRun) => Partial<FolderCheckRun>) => {
    const run = get().runs[tabId]
    if (run) set((s) => ({ runs: { ...s.runs, [tabId]: { ...run, ...change(run) } } }))
  }

  return {
    runs: {},
    request: (tabId) => {
      abort(tabId)
      set((s) => ({ runs: { ...s.runs, [tabId]: REQUESTED } }))
    },
    begin: (tabId, total, environmentName) => {
      abort(tabId)
      const controller = new AbortController()
      controllers.set(tabId, controller)
      set((s) => ({
        runs: {
          ...s.runs,
          [tabId]: { status: 'running', total, results: [], environmentName, startedAt: new Date().toISOString() },
        },
      }))
      return controller
    },
    addResult: (tabId, controller, result) => {
      if (controllers.get(tabId) === controller) patch(tabId, (run) => ({ results: [...run.results, result] }))
    },
    finish: (tabId, controller) => {
      if (controllers.get(tabId) !== controller) return
      controllers.delete(tabId)
      patch(tabId, () => ({ status: 'done' }))
    },
    stop: (tabId) => {
      abort(tabId)
      patch(tabId, () => ({ status: 'stopped' }))
    },
    discard: (tabId) => {
      abort(tabId)
      set((s) => ({ runs: Object.fromEntries(Object.entries(s.runs).filter(([id]) => id !== tabId)) }))
    },
  }
})

// A tab that is gone, however it was closed (its ×, Close All, a deleted project, signing out), takes
// its run with it.
useUIStore.subscribe((state, previous) => {
  if (state.openTabs === previous.openTabs) return
  for (const tabId of Object.keys(useFolderCheckStore.getState().runs)) {
    const wasOpen = previous.openTabs.some((t) => t.id === tabId)
    if (wasOpen && !state.openTabs.some((t) => t.id === tabId)) useFolderCheckStore.getState().discard(tabId)
  }
})
