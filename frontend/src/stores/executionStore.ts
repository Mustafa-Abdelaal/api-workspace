import { create } from 'zustand'
import type { ExecutionStatus, ExecutionResponse, ExecutionRequest } from '@/types/execution'
import type { ChainRule } from '@/types/chain'

export interface TabExecution {
  status: ExecutionStatus
  response: ExecutionResponse | null
  error: string | null
  lastExecutedRequest: ExecutionRequest | null
  /** The credential names masked when `lastExecutedRequest` was sent — Save as Example masks
   * that request with these, not with whatever the Auth tab says by the time it's saved. */
  lastExecutedCredentialKeys?: CredentialKeys | null
  /** The values the body's credential-named variables were sent as (`bodySecretValues`) —
   * Save as Example masks them in the stored request body (HIST-MASK-REQ). */
  lastExecutedBodySecrets?: string[] | null
  /** The user stopped the last Send: the tab shows what it showed before that Send, with a
   * neutral "stopped" notice instead of a failure. Cleared by the next Send. */
  stopped?: boolean
  /** The extraction rules whose value the last Send saved (they run on Send only), so the
   * Extractions tab can tell a rule that saved from one added, edited or not saved since. */
  lastAppliedRules?: ChainRule[]
}

export interface CredentialKeys {
  headers: string[]
  query: string[]
}

interface ExecutionState {
  tabs: Record<string, TabExecution>
  setLoading: (tabId: string) => void
  setSuccess: (tabId: string, response: ExecutionResponse) => void
  /** Records the extraction rules whose value the last Send actually saved. */
  setAppliedRules: (tabId: string, rules: ChainRule[]) => void
  setError: (tabId: string, error: string) => void
  /** Puts the tab back to `previous` (its state before the stopped Send) and marks it stopped. */
  setStopped: (tabId: string, previous: TabExecution | undefined) => void
  setLastExecutedRequest: (tabId: string, request: ExecutionRequest, credentialKeys?: CredentialKeys, bodySecrets?: string[]) => void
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
          lastExecutedBodySecrets: s.tabs[tabId]?.lastExecutedBodySecrets ?? null,
        },
      },
    })),

  setSuccess: (tabId, response) =>
    set((s) => ({
      tabs: {
        ...s.tabs,
        [tabId]: { ...s.tabs[tabId], status: 'success', response, error: null, stopped: false, lastAppliedRules: [] },
      },
    })),

  setAppliedRules: (tabId, rules) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { ...s.tabs[tabId], lastAppliedRules: rules } },
    })),

  setError: (tabId, error) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { ...s.tabs[tabId], status: 'error', response: null, error, stopped: false } },
    })),

  setStopped: (tabId, previous) =>
    set((s) => ({
      tabs: {
        ...s.tabs,
        [tabId]: {
          status: previous?.status ?? 'idle',
          response: previous?.response ?? null,
          error: previous?.error ?? null,
          lastExecutedRequest: previous?.lastExecutedRequest ?? null,
          lastExecutedCredentialKeys: previous?.lastExecutedCredentialKeys ?? null,
          lastExecutedBodySecrets: previous?.lastExecutedBodySecrets ?? null,
          lastAppliedRules: previous?.lastAppliedRules,
          stopped: true,
        },
      },
    })),

  setLastExecutedRequest: (tabId, request, credentialKeys, bodySecrets) =>
    set((s) => ({
      tabs: {
        ...s.tabs,
        [tabId]: {
          ...s.tabs[tabId],
          lastExecutedRequest: request,
          lastExecutedCredentialKeys: credentialKeys ?? null,
          lastExecutedBodySecrets: bodySecrets ?? null,
        },
      },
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
