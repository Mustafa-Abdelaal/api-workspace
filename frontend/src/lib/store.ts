import { create } from 'zustand'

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
   */
  closeTab: (id: string) => void

  setActiveTab: (id: string) => void
}

// ── Combined store ────────────────────────────────────────────────────────────

export const useUIStore = create<UIState & TabState>((set, get) => ({
  // UI
  sidebarOpen: true,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  selectedProjectId: null,
  setSelectedProject: (id) => set({ selectedProjectId: id }),

  // Tabs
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
    const { openTabs, activeTabId } = get()
    const idx = openTabs.findIndex((t) => t.id === id)
    if (idx === -1) return

    const next = openTabs.filter((t) => t.id !== id)
    let nextActiveId = activeTabId

    if (activeTabId === id) {
      // Prefer the tab to the right; fall back to left; null when none remain
      const successor = next[idx] ?? next[idx - 1] ?? null
      nextActiveId = successor?.id ?? null
    }

    set({ openTabs: next, activeTabId: nextActiveId })
  },

  setActiveTab: (id) => set({ activeTabId: id }),
}))

// ── Derived selectors ─────────────────────────────────────────────────────────

/** Returns the active WorkspaceTab, or null when no tab is active. */
export function useActiveTab(): WorkspaceTab | null {
  return useUIStore((s) => s.openTabs.find((t) => t.id === s.activeTabId) ?? null)
}
