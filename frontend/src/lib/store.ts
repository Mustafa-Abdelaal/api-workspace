import { create } from 'zustand'
import type { HttpMethod } from '@/types/endpoint'
import type { RequestDraft, RequestHeader, ResponseResult } from '@/types/request'
import type { ChainRule, ChainRuleScope } from '@/types/chain'

// ── UI State ──────────────────────────────────────────────────────────────────

interface UIState {
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void

  selectedProjectId: string | null
  setSelectedProject: (id: string | null) => void
}

// ── Tab State ─────────────────────────────────────────────────────────────────

export interface WorkspaceTab {
  /** The endpoint's id — also used as the tab's unique key. */
  id: string
  endpointId: string
  /** Needed to invalidate / resolve the correct endpoint list query. */
  projectId: string
}

interface TabState {
  openTabs: WorkspaceTab[]
  activeTabId: string | null

  /**
   * Open a tab for the given endpoint.
   * If a tab for this endpoint is already open, it is simply activated (no duplicate).
   */
  openTab: (tab: WorkspaceTab) => void

  /**
   * Close a tab by its id.
   * When closing the active tab, the adjacent tab (right if available, else left) is activated.
   * When no tabs remain, activeTabId is set to null.
   * Also removes the tab's request draft and response result from the store.
   */
  closeTab: (id: string) => void

  setActiveTab: (id: string) => void
}

// ── Request State ─────────────────────────────────────────────────────────────

interface RequestState {
  /** Per-tab request drafts, keyed by tabId. */
  requestDrafts: Record<string, RequestDraft>

  /** Per-tab execution results, keyed by tabId. null = not yet executed. */
  responseResults: Record<string, ResponseResult | null>

  /** Per-tab in-flight indicator, keyed by tabId. Stored in Zustand so the
   *  loading state survives tab switches — the spinner stays visible when you
   *  leave a tab mid-request and come back after it completes. */
  requestLoading: Record<string, boolean>

  setRequestLoading: (tabId: string, loading: boolean) => void

  /**
   * Initialise a draft for `tabId` using the endpoint's defaults.
   * Idempotent: if a draft already exists for this tab it is left untouched,
   * so switching back to an existing tab never resets in-progress edits.
   */
  initDraft: (tabId: string, defaults: Pick<RequestDraft, 'method' | 'url'>) => void

  setDraftMethod: (tabId: string, method: HttpMethod) => void
  setDraftUrl: (tabId: string, url: string) => void

  /** Append a new blank, enabled header row to the tab's draft. */
  addHeader: (tabId: string) => void

  /** Remove a header row by its stable id. */
  removeHeader: (tabId: string, headerId: string) => void

  /** Patch any subset of a header row's fields (key, value, enabled). */
  updateHeader: (
    tabId: string,
    headerId: string,
    patch: Partial<Omit<RequestHeader, 'id'>>,
  ) => void

  setDraftBody: (tabId: string, body: string) => void

  /**
   * Replace the tab's headers and body from a saved example snapshot.
   * No-ops if the draft for tabId does not exist yet.
   */
  loadExampleIntoDraft: (tabId: string, headers: RequestHeader[], body: string) => void

  /** Store the result of a fetch execution. Pass null to reset to idle. */
  setResponseResult: (tabId: string, result: ResponseResult | null) => void

  /** Remove all request/response state for this tab. Called by closeTab. */
  clearDraft: (tabId: string) => void
}

// ── Variable State ────────────────────────────────────────────────────────────

export interface VariableRow {
  id: string
  key: string
  value: string
}

/** @deprecated Use VariableRow */
export type GlobalVariableRow = VariableRow

export interface EnvironmentRecord {
  id: string
  name: string
  variables: VariableRow[]
}

interface VariableState {
  globalVariables: VariableRow[]
  addGlobalVariable: () => void
  updateGlobalVariable: (id: string, patch: Partial<Omit<VariableRow, 'id'>>) => void
  removeGlobalVariable: (id: string) => void
  globalVariablesPanelOpen: boolean
  toggleGlobalVariablesPanel: () => void
}

interface EnvironmentState {
  environments: EnvironmentRecord[]
  activeEnvironmentId: string | null
  addEnvironment: () => void
  removeEnvironment: (id: string) => void
  renameEnvironment: (id: string, name: string) => void
  setActiveEnvironment: (id: string | null) => void
  addEnvVariable: (envId: string) => void
  updateEnvVariable: (envId: string, varId: string, patch: Partial<Omit<VariableRow, 'id'>>) => void
  removeEnvVariable: (envId: string, varId: string) => void
}

interface ProjectVariableState {
  projectVariables: Record<string, VariableRow[]>
  addProjectVariable: (projectId: string) => void
  updateProjectVariable: (projectId: string, varId: string, patch: Partial<Omit<VariableRow, 'id'>>) => void
  removeProjectVariable: (projectId: string, varId: string) => void
}

// ── Chain Rule State ──────────────────────────────────────────────────────────

interface ChainRuleState {
  /** Per-tab extraction rules, keyed by tabId. */
  chainRules: Record<string, ChainRule[]>

  addChainRule: (tabId: string) => void
  updateChainRule: (tabId: string, id: string, patch: Partial<Omit<ChainRule, 'id'>>) => void
  removeChainRule: (tabId: string, id: string) => void

  /** Upsert a variable by key; creates a new row if the key does not exist. */
  upsertGlobalVariable: (key: string, value: string) => void
  upsertProjectVariable: (projectId: string, key: string, value: string) => void
  upsertEnvVariable: (envId: string, key: string, value: string) => void
}

// ── Combined store ────────────────────────────────────────────────────────────

export const useUIStore = create<UIState & TabState & RequestState & VariableState & EnvironmentState & ProjectVariableState & ChainRuleState>((set, get) => ({
  // ── UI ──────────────────────────────────────────────────────────────────────
  sidebarOpen: true,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  selectedProjectId: null,
  setSelectedProject: (id) => set({ selectedProjectId: id }),

  // ── Tabs ─────────────────────────────────────────────────────────────────────
  openTabs: [],
  activeTabId: null,

  openTab: (tab) => {
    const { openTabs } = get()
    const existing = openTabs.find((t) => t.id === tab.id)
    if (existing) {
      set({ activeTabId: existing.id })
      return
    }
    set({ openTabs: [...openTabs, tab], activeTabId: tab.id })
  },

  closeTab: (id) => {
    const { openTabs, activeTabId, requestDrafts, responseResults, requestLoading } = get()
    const idx = openTabs.findIndex((t) => t.id === id)
    if (idx === -1) return

    const next = openTabs.filter((t) => t.id !== id)
    let nextActiveId = activeTabId

    if (activeTabId === id) {
      // Prefer the tab to the right; fall back to left; null when none remain
      const successor = next[idx] ?? next[idx - 1] ?? null
      nextActiveId = successor?.id ?? null
    }

    // Clean up per-tab request state atomically with the tab removal
    const nextDrafts = { ...requestDrafts }
    delete nextDrafts[id]
    const nextResults = { ...responseResults }
    delete nextResults[id]
    const nextLoading = { ...requestLoading }
    delete nextLoading[id]
    const nextChainRules = { ...get().chainRules }
    delete nextChainRules[id]

    set({
      openTabs: next,
      activeTabId: nextActiveId,
      requestDrafts: nextDrafts,
      responseResults: nextResults,
      requestLoading: nextLoading,
      chainRules: nextChainRules,
    })
  },

  setActiveTab: (id) => set({ activeTabId: id }),

  // ── Request State ─────────────────────────────────────────────────────────────
  requestDrafts: {},
  responseResults: {},
  requestLoading: {},

  setRequestLoading: (tabId, loading) => {
    set((s) => ({ requestLoading: { ...s.requestLoading, [tabId]: loading } }))
  },

  initDraft: (tabId, defaults) => {
    const { requestDrafts } = get()
    if (requestDrafts[tabId]) return // idempotent — preserve existing edits
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: {
          method: defaults.method,
          url: defaults.url,
          headers: [],
          body: '',
        },
      },
    })
  },

  setDraftMethod: (tabId, method) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, method },
      },
    })
  },

  setDraftUrl: (tabId, url) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, url },
      },
    })
  },

  addHeader: (tabId) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    const newHeader: RequestHeader = {
      id: crypto.randomUUID(),
      key: '',
      value: '',
      enabled: true,
    }
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, headers: [...existing.headers, newHeader] },
      },
    })
  },

  removeHeader: (tabId, headerId) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: {
          ...existing,
          headers: existing.headers.filter((h) => h.id !== headerId),
        },
      },
    })
  },

  updateHeader: (tabId, headerId, patch) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: {
          ...existing,
          headers: existing.headers.map((h) =>
            h.id === headerId ? { ...h, ...patch } : h,
          ),
        },
      },
    })
  },

  setDraftBody: (tabId, body) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, body },
      },
    })
  },

  loadExampleIntoDraft: (tabId, headers, body) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, headers, body },
      },
    })
  },

  setResponseResult: (tabId, result) => {
    set((s) => ({
      responseResults: { ...s.responseResults, [tabId]: result },
    }))
  },

  clearDraft: (tabId) => {
    const { requestDrafts, responseResults, requestLoading, chainRules } = get()
    const nextDrafts = { ...requestDrafts }
    delete nextDrafts[tabId]
    const nextResults = { ...responseResults }
    delete nextResults[tabId]
    const nextLoading = { ...requestLoading }
    delete nextLoading[tabId]
    const nextChainRules = { ...chainRules }
    delete nextChainRules[tabId]
    set({ requestDrafts: nextDrafts, responseResults: nextResults, requestLoading: nextLoading, chainRules: nextChainRules })
  },

  // ── Variable State ──────────────────────────────────────────────────────────
  globalVariables: [],
  globalVariablesPanelOpen: false,

  addGlobalVariable: () => {
    const row: GlobalVariableRow = { id: crypto.randomUUID(), key: '', value: '' }
    set((s) => ({ globalVariables: [...s.globalVariables, row] }))
  },

  updateGlobalVariable: (id, patch) => {
    set((s) => ({
      globalVariables: s.globalVariables.map((r) =>
        r.id === id ? { ...r, ...patch } : r,
      ),
    }))
  },

  removeGlobalVariable: (id) => {
    set((s) => ({ globalVariables: s.globalVariables.filter((r) => r.id !== id) }))
  },

  toggleGlobalVariablesPanel: () => {
    set((s) => ({ globalVariablesPanelOpen: !s.globalVariablesPanelOpen }))
  },

  // ── Environment State ───────────────────────────────────────────────────────
  environments: [],
  activeEnvironmentId: null,

  addEnvironment: () => {
    const { environments } = get()
    const record: EnvironmentRecord = {
      id: crypto.randomUUID(),
      name: `Environment ${environments.length + 1}`,
      variables: [],
    }
    set({ environments: [...environments, record] })
  },

  removeEnvironment: (id) => {
    set((s) => ({
      environments: s.environments.filter((e) => e.id !== id),
      activeEnvironmentId: s.activeEnvironmentId === id ? null : s.activeEnvironmentId,
    }))
  },

  renameEnvironment: (id, name) => {
    set((s) => ({
      environments: s.environments.map((e) => (e.id === id ? { ...e, name } : e)),
    }))
  },

  setActiveEnvironment: (id) => set({ activeEnvironmentId: id }),

  addEnvVariable: (envId) => {
    const row: VariableRow = { id: crypto.randomUUID(), key: '', value: '' }
    set((s) => ({
      environments: s.environments.map((e) =>
        e.id === envId ? { ...e, variables: [...e.variables, row] } : e,
      ),
    }))
  },

  updateEnvVariable: (envId, varId, patch) => {
    set((s) => ({
      environments: s.environments.map((e) =>
        e.id === envId
          ? { ...e, variables: e.variables.map((v) => (v.id === varId ? { ...v, ...patch } : v)) }
          : e,
      ),
    }))
  },

  removeEnvVariable: (envId, varId) => {
    set((s) => ({
      environments: s.environments.map((e) =>
        e.id === envId ? { ...e, variables: e.variables.filter((v) => v.id !== varId) } : e,
      ),
    }))
  },

  // ── Project Variable State ──────────────────────────────────────────────────
  projectVariables: {},

  addProjectVariable: (projectId) => {
    const row: VariableRow = { id: crypto.randomUUID(), key: '', value: '' }
    set((s) => ({
      projectVariables: {
        ...s.projectVariables,
        [projectId]: [...(s.projectVariables[projectId] ?? []), row],
      },
    }))
  },

  updateProjectVariable: (projectId, varId, patch) => {
    set((s) => ({
      projectVariables: {
        ...s.projectVariables,
        [projectId]: (s.projectVariables[projectId] ?? []).map((v) =>
          v.id === varId ? { ...v, ...patch } : v,
        ),
      },
    }))
  },

  removeProjectVariable: (projectId, varId) => {
    set((s) => ({
      projectVariables: {
        ...s.projectVariables,
        [projectId]: (s.projectVariables[projectId] ?? []).filter((v) => v.id !== varId),
      },
    }))
  },

  // ── Chain Rule State ──────────────────────────────────────────────────────────
  chainRules: {},

  addChainRule: (tabId) => {
    const rule: ChainRule = {
      id: crypto.randomUUID(),
      jsonPath: '',
      variableKey: '',
      scope: 'env' as ChainRuleScope,
    }
    set((s) => ({
      chainRules: {
        ...s.chainRules,
        [tabId]: [...(s.chainRules[tabId] ?? []), rule],
      },
    }))
  },

  updateChainRule: (tabId, id, patch) => {
    set((s) => ({
      chainRules: {
        ...s.chainRules,
        [tabId]: (s.chainRules[tabId] ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)),
      },
    }))
  },

  removeChainRule: (tabId, id) => {
    set((s) => ({
      chainRules: {
        ...s.chainRules,
        [tabId]: (s.chainRules[tabId] ?? []).filter((r) => r.id !== id),
      },
    }))
  },

  upsertGlobalVariable: (key, value) => {
    set((s) => {
      const existing = s.globalVariables.find((v) => v.key === key)
      if (existing) {
        return { globalVariables: s.globalVariables.map((v) => (v.key === key ? { ...v, value } : v)) }
      }
      return { globalVariables: [...s.globalVariables, { id: crypto.randomUUID(), key, value }] }
    })
  },

  upsertProjectVariable: (projectId, key, value) => {
    set((s) => {
      const vars = s.projectVariables[projectId] ?? []
      const existing = vars.find((v) => v.key === key)
      const next = existing
        ? vars.map((v) => (v.key === key ? { ...v, value } : v))
        : [...vars, { id: crypto.randomUUID(), key, value }]
      return { projectVariables: { ...s.projectVariables, [projectId]: next } }
    })
  },

  upsertEnvVariable: (envId, key, value) => {
    set((s) => ({
      environments: s.environments.map((e) => {
        if (e.id !== envId) return e
        const existing = e.variables.find((v) => v.key === key)
        const next = existing
          ? e.variables.map((v) => (v.key === key ? { ...v, value } : v))
          : [...e.variables, { id: crypto.randomUUID(), key, value }]
        return { ...e, variables: next }
      }),
    }))
  },
}))

// ── Derived selectors ─────────────────────────────────────────────────────────

/** Returns the active WorkspaceTab, or null when no tab is active. */
export function useActiveTab(): WorkspaceTab | null {
  return useUIStore((s) => s.openTabs.find((t) => t.id === s.activeTabId) ?? null)
}

// ── Test helpers ──────────────────────────────────────────────────────────────

/** Reset all mutable per-session UI state. Call in beforeEach to prevent cross-test pollution. */
export function resetUIStore() {
  useUIStore.setState({
    openTabs: [],
    activeTabId: null,
    requestDrafts: {},
    responseResults: {},
    requestLoading: {},
    globalVariables: [],
    globalVariablesPanelOpen: false,
    environments: [],
    activeEnvironmentId: null,
    projectVariables: {},
    chainRules: {},
  })
}
