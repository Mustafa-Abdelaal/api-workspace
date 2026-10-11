import { create } from 'zustand'
import type { ExecutionStatus, ExecutionResponse, ExecutionRequest } from '@/types/execution'

interface TabExecution {
  status: ExecutionStatus
  response: ExecutionResponse | null
  error: string | null
  lastExecutedRequest: ExecutionRequest | null
  /** The credential names masked when `lastExecutedRequest` was sent — Save as Example masks
   * that request with these, not with whatever the Auth tab says by the time it's saved. */
  lastExecutedCredentialKeys?: CredentialKeys | null
}

export interface CredentialKeys {
  headers: string[]
  query: string[]
}

interface ExecutionState {
  tabs: Record<string, TabExecution>
  setLoading: (tabId: string) => void
  setSuccess: (tabId: string, response: ExecutionResponse) => void
  setError: (tabId: string, error: string) => void
  setLastExecutedRequest: (tabId: string, request: ExecutionRequest, credentialKeys?: CredentialKeys) => void
  clearTab: (tabId: string) => void
}

export const useExecutionStore = create<ExecutionState>((set) => ({
  tabs: {},

  setLoading: (tabId) =>
    set((s) => ({
      tabs: {
        ...s.tabs,
        [tabId]: {
          status: 'loading',
          response: null,
          error: null,
          lastExecutedRequest: s.tabs[tabId]?.lastExecutedRequest ?? null,
          lastExecutedCredentialKeys: s.tabs[tabId]?.lastExecutedCredentialKeys ?? null,
        },
      },
    })),

  setSuccess: (tabId, response) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { ...s.tabs[tabId], status: 'success', response, error: null } },
    })),

  setError: (tabId, error) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { ...s.tabs[tabId], status: 'error', response: null, error } },
    })),

  setLastExecutedRequest: (tabId, request, credentialKeys) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { ...s.tabs[tabId], lastExecutedRequest: request, lastExecutedCredentialKeys: credentialKeys ?? null } },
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
