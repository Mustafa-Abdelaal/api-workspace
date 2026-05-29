import { create } from 'zustand'
import type { ExecutionStatus, ExecutionResponse } from '@/types/execution'

interface TabExecution {
  status: ExecutionStatus
  response: ExecutionResponse | null
  error: string | null
}

interface ExecutionState {
  tabs: Record<string, TabExecution>
  setLoading: (tabId: string) => void
  setSuccess: (tabId: string, response: ExecutionResponse) => void
  setError: (tabId: string, error: string) => void
  clearTab: (tabId: string) => void
}

export const useExecutionStore = create<ExecutionState>((set) => ({
  tabs: {},

  setLoading: (tabId) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { status: 'loading', response: null, error: null } },
    })),

  setSuccess: (tabId, response) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { status: 'success', response, error: null } },
    })),

  setError: (tabId, error) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { status: 'error', response: null, error } },
    })),

  clearTab: (tabId) =>
    set((s) => {
      const next = { ...s.tabs }
      delete next[tabId]
      return { tabs: next }
    }),
}))

export function resetExecutionStore() {
  useExecutionStore.setState({ tabs: {} })
}
