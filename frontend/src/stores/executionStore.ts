import { create } from 'zustand'
import { useResponseViewState } from './responseViewStateStore'
import type { ExecutionStatus, ExecutionResponse, ExecutionRequest, JournalEntry } from '@/types/execution'
import type { ChainRule } from '@/types/chain'
import type { HistoryAuthMode } from '@/lib/historySettings'

export interface TabExecution {
  status: ExecutionStatus
  response: ExecutionResponse | null
  error: string | null
  /** The error was a failed dispatch of `lastExecutedRequest`, so the error view can show its URL. */
  errorAfterSend?: boolean
  lastExecutedRequest: ExecutionRequest | null
  /** The credential names masked when `lastExecutedRequest` was sent — Save as Example masks
   * that request with these, not with whatever the Auth tab says by the time it's saved. */
  lastExecutedCredentialKeys?: CredentialKeys | null
  /** The values the body's credential-named variables were sent as (`bodySecretValues`) —
   * Save as Example masks them in the stored request body (HIST-MASK-REQ). */
  lastExecutedBodySecrets?: string[] | null
  /** The values the URL's credential-named (Secret) variables were sent as (`urlSecretValues`) —
   * masked in the on-screen called-URL line (SEC-03). */
  lastExecutedUrlSecrets?: string[] | null
  /** Every variable the URL used, by name, with the value it was sent as (`urlVariableValues`) — the
   * called-URL line masks the ones switched to Secret since the Send (SEC-03). */
  lastExecutedUrlVariables?: Record<string, string> | null
  /** What the copied bug report needs about that Send beyond the request itself. */
  lastExecutedContext?: SentContext | null
  /** When `lastExecutedRequest` was set (ISO time) — a History tab's strip says when it was sent again. */
  lastExecutedAt?: string | null
  /** The user stopped the last Send: the tab shows what it showed before that Send, with a
   * neutral "stopped" notice instead of a failure. Cleared by the next Send. */
  stopped?: boolean
  /** The extraction rules whose value the last Send saved (they run on Send only), so the
   * Extractions tab can tell a rule that saved from one added, edited or not saved since. */
  lastAppliedRules?: ChainRule[]
  /** The environment this response was sent with — used to show a "From <name>" marker when
   * the selected environment differs. Client-only, never persisted. */
  sentEnvironment?: { id: string; name: string } | null
  /** Whether the tab is showing the recorded response instead of its latest Send — per tab,
   * kept across tab switches, reset back to Now on every Send. */
  showsRecorded?: boolean
}

/** What became of the History row one Send of a History tab tried to save, keyed to the request it sent
 *  (`ExecutionRequest` identity), so the tab's strip never says it of a later, refused Send. */
export interface HistorySave {
  request: ExecutionRequest
  saved: 'pending' | 'saved' | 'failed'
  /** The Send got no response (a network failure), so the row records status 0. */
  noResponse: boolean
  /** What the Send went out with: the request as recorded, or the current settings swapped in. The strip
   *  tells it, whatever the tab's choice is by then. */
  settings: 'recorded' | 'current'
  /** The credential the Send really carried: the project's login, a token of the user's own, or none (also when
   *  the login was held back from an address that is none of the project's environments). */
  auth: HistoryAuthMode
}

export interface SentContext {
  /** The environment the request was sent with, kept even when no response came back. */
  environmentName: string | null
  /** The values the headers' Secret variables were sent as. */
  headerSecrets: string[]
  /** Every variable the headers and body used, by name: one switched to Secret since is masked too. */
  variables: Record<string, string>
}

export interface CredentialKeys {
  headers: string[]
  query: string[]
}

/** A tab's last Send went to two environments: the selected one (the tab's own answer) and a second one
 *  (the answer under `compareExecutionKey`). */
export interface Comparison {
  first: { id: string | null; name: string }
  second: { id: string; name: string }
  /** The second Send: waiting for that environment to load, on its way, or over. */
  secondState: 'queued' | 'sending' | 'done'
  queuedAt: number
  /** The tab's response when both were sent: it is the old answer until a new one replaces it. */
  replaced: ExecutionResponse | null
  /** "Also mark values" is on. */
  values: boolean
}

interface ExecutionState {
  tabs: Record<string, TabExecution>
  /** A History tab's recording, kept for the tab's lifetime as the baseline its What changed list
   * compares against. A copy of one History row, not server state to refetch: the row can be pruned
   * from the endpoint's History (the 50-row cap) by the very Send the tab makes, and the tab must
   * keep its baseline when that happens. Cleared with the tab (`clearTab`). */
  recordedEntries: Record<string, JournalEntry>
  setRecordedEntry: (tabId: string, entry: JournalEntry) => void
  /** The latest History save of a tab's Send (`HistorySave`); cleared with the tab. */
  historySaves: Record<string, HistorySave>
  setHistorySave: (tabId: string, save: HistorySave) => void
  comparisons: Record<string, Comparison>
  /** Starts a comparison, dropping the second answer of an earlier one. */
  startComparison: (tabId: string, first: Comparison['first'], second: Comparison['second']) => void
  /** `queuedAt` names the comparison the caller started for: a call for an earlier one is ignored. */
  setSecondState: (tabId: string, secondState: Comparison['secondState'], queuedAt?: number) => void
  setCompareValues: (tabId: string, values: boolean) => void
  clearComparison: (tabId: string) => void
  setLoading: (tabId: string) => void
  setSuccess: (tabId: string, response: ExecutionResponse, sentEnvironment?: { id: string; name: string } | null) => void
  /** Records the extraction rules whose value the last Send actually saved. */
  setAppliedRules: (tabId: string, rules: ChainRule[]) => void
  /** `afterSend`: the error came from dispatching the request now in `lastExecutedRequest` (not a block before it), so its URL belongs to the error. */
  setError: (tabId: string, error: string, afterSend?: boolean) => void
  /** Puts the tab back to `previous` (its state before the stopped Send) and marks it stopped. */
  setStopped: (tabId: string, previous: TabExecution | undefined) => void
  setLastExecutedRequest: (tabId: string, request: ExecutionRequest, credentialKeys?: CredentialKeys, bodySecrets?: string[], urlSecrets?: string[], urlVariables?: Record<string, string>, context?: SentContext) => void
  setShowsRecorded: (tabId: string, value: boolean) => void
  clearTab: (tabId: string) => void
}

/**
 * The tabs whose empty response panel already played `empty-appear` (anime effects). Plain memory
 * beside the store, not state to render from: a tab stays in it until its panel shows anything
 * else, so a re-render, a tab switch or a remount of the viewer never replays the effect. Cleared
 * with the tab (`clearTab`) and by `resetExecutionStore`.
 */
export const announcedEmptyTabs = new Set<string>()

/** Where a tab's send to a second environment keeps its own answer, beside the tab's. */
export const compareExecutionKey = (tabId: string) => `${tabId}:compare`

export const useExecutionStore = create<ExecutionState>((set) => ({
  tabs: {},
  recordedEntries: {},
  historySaves: {},
  comparisons: {},

  startComparison: (tabId, first, second) =>
    set((s) => {
      const tabs = { ...s.tabs }
      delete tabs[compareExecutionKey(tabId)]
      // An earlier Send's failure or stop is not this one's answer: the side waits while a token is fetched.
      const old = s.tabs[tabId]
      if (old) tabs[tabId] = { ...old, stopped: false, ...(old.status === 'error' ? { status: 'idle' as const, error: null } : {}) }
      const comparison: Comparison = { first, second, secondState: 'queued', queuedAt: Date.now(), replaced: s.tabs[tabId]?.response ?? null, values: s.comparisons[tabId]?.values ?? false }
      return { tabs, comparisons: { ...s.comparisons, [tabId]: comparison } }
    }),

  setSecondState: (tabId, secondState, queuedAt) =>
    set((s) => {
      const comparison = s.comparisons[tabId]
      if (!comparison || (queuedAt !== undefined && comparison.queuedAt !== queuedAt)) return s
      return { comparisons: { ...s.comparisons, [tabId]: { ...comparison, secondState } } }
    }),

  setCompareValues: (tabId, values) =>
    set((s) => (s.comparisons[tabId] ? { comparisons: { ...s.comparisons, [tabId]: { ...s.comparisons[tabId], values } } } : s)),

  clearComparison: (tabId) =>
    set((s) => {
      if (!s.comparisons[tabId]) return s
      const comparisons = { ...s.comparisons }
      delete comparisons[tabId]
      return { comparisons }
    }),

  setHistorySave: (tabId, save) => set((s) => ({ historySaves: { ...s.historySaves, [tabId]: save } })),

  setRecordedEntry: (tabId, entry) => set((s) => ({ recordedEntries: { ...s.recordedEntries, [tabId]: entry } })),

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
          lastExecutedUrlSecrets: s.tabs[tabId]?.lastExecutedUrlSecrets ?? null,
          lastExecutedUrlVariables: s.tabs[tabId]?.lastExecutedUrlVariables ?? null,
          lastExecutedAt: s.tabs[tabId]?.lastExecutedAt ?? null,
          lastExecutedContext: s.tabs[tabId]?.lastExecutedContext ?? null,
        },
      },
    })),

  setSuccess: (tabId, response, sentEnvironment) =>
    set((s) => ({
      tabs: {
        ...s.tabs,
        [tabId]: { ...s.tabs[tabId], status: 'success', response, error: null, stopped: false, lastAppliedRules: [], sentEnvironment: sentEnvironment ?? null, showsRecorded: false },
      },
    })),

  setAppliedRules: (tabId, rules) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { ...s.tabs[tabId], lastAppliedRules: rules } },
    })),

  setError: (tabId, error, afterSend) =>
    set((s) => ({
      tabs: { ...s.tabs, [tabId]: { ...s.tabs[tabId], status: 'error', response: null, error, errorAfterSend: afterSend === true, stopped: false, showsRecorded: false } },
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
          lastExecutedUrlSecrets: previous?.lastExecutedUrlSecrets ?? null,
          lastExecutedUrlVariables: previous?.lastExecutedUrlVariables ?? null,
          errorAfterSend: previous?.errorAfterSend,
          lastExecutedAt: previous?.lastExecutedAt ?? null,
          lastExecutedContext: previous?.lastExecutedContext ?? null,
          lastAppliedRules: previous?.lastAppliedRules,
          stopped: true,
          sentEnvironment: previous?.sentEnvironment ?? null,
        },
      },
    })),

  setLastExecutedRequest: (tabId, request, credentialKeys, bodySecrets, urlSecrets, urlVariables, context) =>
    set((s) => ({
      tabs: {
        ...s.tabs,
        [tabId]: {
          ...s.tabs[tabId],
          lastExecutedRequest: request,
          lastExecutedCredentialKeys: credentialKeys ?? null,
          lastExecutedBodySecrets: bodySecrets ?? null,
          lastExecutedUrlSecrets: urlSecrets ?? null,
          lastExecutedUrlVariables: urlVariables ?? null,
          lastExecutedContext: context ?? null,
          lastExecutedAt: new Date().toISOString(),
        },
      },
    })),

  setShowsRecorded: (tabId, value) =>
    set((s) => ({
      tabs: {
        ...s.tabs,
        [tabId]: { ...s.tabs[tabId], showsRecorded: value },
      },
    })),

  clearTab: (tabId) => {
    // A closed tab forgets where its response was scrolled and which nodes were folded.
    useResponseViewState.getState().clearTab(tabId)
    announcedEmptyTabs.delete(tabId)
    const compare = compareExecutionKey(tabId)
    useResponseViewState.getState().clearTab(compare)
    set((s) => {
      const next = { ...s.tabs }
      delete next[tabId]
      delete next[compare]
      const recorded = { ...s.recordedEntries }
      delete recorded[tabId]
      const saves = { ...s.historySaves }
      delete saves[tabId]
      delete saves[compare]
      const comparisons = { ...s.comparisons }
      delete comparisons[tabId]
      return { tabs: next, recordedEntries: recorded, historySaves: saves, comparisons }
    })
  },
}))

export function resetExecutionStore() {
  announcedEmptyTabs.clear()
  useExecutionStore.setState({ tabs: {}, recordedEntries: {}, historySaves: {}, comparisons: {} })
}
