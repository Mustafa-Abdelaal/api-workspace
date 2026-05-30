import { create } from 'zustand'
import type { HttpMethod } from '@/types/endpoint'
import type { RequestDraft, RequestHeader } from '@/types/request'
import type { ChainRule, ChainRuleScope } from '@/types/chain'
import { useExecutionStore } from '@/stores/executionStore'

// ── Theme initialisation (runs at module load, before first render) ───────────

const _storedTheme = (localStorage.getItem('theme') as 'dark' | 'light') ?? 'dark'
document.documentElement.classList.toggle('dark', _storedTheme === 'dark')

// ── UI State ──────────────────────────────────────────────────────────────────

interface UIState {
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void

  selectedProjectId: string | null
  setSelectedProject: (id: string | null) => void

  theme: 'dark' | 'light'
  toggleTheme: () => void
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

interface VariableState {
  globalVariables: VariableRow[]
  addGlobalVariable: () => void
  updateGlobalVariable: (id: string, patch: Partial<Omit<VariableRow, 'id'>>) => void
  removeGlobalVariable: (id: string) => void
  globalVariablesPanelOpen: boolean
  toggleGlobalVariablesPanel: () => void
}

interface EnvironmentState {
  /** ID of the currently selected environment — pure UI selection state. */
  activeEnvironmentId: string | null
  setActiveEnvironment: (id: string | null) => void
}

// ── Chain Rule State ──────────────────────────────────────────────────────────

interface ChainRuleState {
  /** Per-tab extraction rules, keyed by tabId. */
  chainRules: Record<string, ChainRule[]>

  addChainRule: (tabId: string) => void
  updateChainRule: (tabId: string, id: string, patch: Partial<Omit<ChainRule, 'id'>>) => void
  removeChainRule: (tabId: string, id: string) => void

  /** Upsert a global variable by key; creates a new row if the key does not exist. */
  upsertGlobalVariable: (key: string, value: string) => void
}

// ── Combined store ────────────────────────────────────────────────────────────

export const useUIStore = create<UIState & TabState & RequestState & VariableState & EnvironmentState & ChainRuleState>((set, get) => ({
  // ── UI ──────────────────────────────────────────────────────────────────────
  sidebarOpen: true,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  selectedProjectId: null,
  setSelectedProject: (id) => set({ selectedProjectId: id }),

  theme: _storedTheme,
  toggleTheme: () => {
    set((s) => {
      const next: 'dark' | 'light' = s.theme === 'dark' ? 'light' : 'dark'
      localStorage.setItem('theme', next)
      document.documentElement.classList.toggle('dark', next === 'dark')
      return { theme: next }
    })
  },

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
    const { openTabs, activeTabId, requestDrafts } = get()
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
    const nextChainRules = { ...get().chainRules }
    delete nextChainRules[id]

    useExecutionStore.getState().clearTab(id)

    set({
      openTabs: next,
      activeTabId: nextActiveId,
      requestDrafts: nextDrafts,
      chainRules: nextChainRules,
    })
  },

  setActiveTab: (id) => set({ activeTabId: id }),

  // ── Request State ─────────────────────────────────────────────────────────────
  requestDrafts: {},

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

  clearDraft: (tabId) => {
    const { requestDrafts, chainRules } = get()
    const nextDrafts = { ...requestDrafts }
    delete nextDrafts[tabId]
    const nextChainRules = { ...chainRules }
    delete nextChainRules[tabId]
    useExecutionStore.getState().clearTab(tabId)
    set({ requestDrafts: nextDrafts, chainRules: nextChainRules })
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
  activeEnvironmentId: localStorage.getItem('activeEnvironmentId') ?? null,
  setActiveEnvironment: (id) => {
    if (id == null) {
      localStorage.removeItem('activeEnvironmentId')
    } else {
      localStorage.setItem('activeEnvironmentId', id)
    }
    set({ activeEnvironmentId: id })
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
}))

// ── Derived selectors ─────────────────────────────────────────────────────────

/** Returns the active WorkspaceTab, or null when no tab is active. */
export function useActiveTab(): WorkspaceTab | null {
  return useUIStore((s) => s.openTabs.find((t) => t.id === s.activeTabId) ?? null)
}

// ── Test helpers ──────────────────────────────────────────────────────────────

/** Reset all mutable per-session UI state. Call in beforeEach to prevent cross-test pollution. */
export function resetUIStore() {
  localStorage.removeItem('activeEnvironmentId')
  localStorage.removeItem('theme')
  document.documentElement.classList.add('dark')
  useUIStore.setState({
    openTabs: [],
    activeTabId: null,
    selectedProjectId: null,
    requestDrafts: {},
    globalVariables: [],
    globalVariablesPanelOpen: false,
    activeEnvironmentId: null,
    chainRules: {},
    theme: 'dark',
  })
}
