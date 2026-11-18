import { create } from 'zustand'

/** Where a reader was in one tab's response: how far it was scrolled and which tree nodes were
 * opened or folded. Held for the response object it was recorded against, so a new response
 * (a Send, a replay) starts at the top again. */
export interface ResponseViewEntry {
  response: object
  scrollTop: number
  /** The view (Pretty or Raw) `scrollTop` was recorded in; another view's position says nothing about this one. */
  scrollMode?: string
  /** Opened (`true`) or folded (`false`) nodes by JSON path; a path not listed keeps the depth default. */
  folds: Record<string, boolean>
}

interface ResponseViewStateStore {
  entries: Record<string, ResponseViewEntry>
  /** The saved place for `tabId`, or undefined when none is saved or it belongs to an older response. */
  get: (tabId: string, response: object) => ResponseViewEntry | undefined
  setScrollTop: (tabId: string, response: object, scrollTop: number, mode?: string) => void
  setFold: (tabId: string, response: object, path: string, open: boolean) => void
  /** Forget a tab's place — its tab was closed. */
  clearTab: (tabId: string) => void
}

/** In-memory only, per tab. Scroll and fold writes mutate the tab's entry in place and never notify:
 * they fire on every scroll event and, for "Expand all" on a big response, once per node, and
 * nothing renders from them — they are read once when the view mounts. */
export const useResponseViewState = create<ResponseViewStateStore>((set, get) => {
  function entryFor(tabId: string, response: object): ResponseViewEntry {
    const existing = get().entries[tabId]
    if (existing && existing.response === response) return existing
    const fresh: ResponseViewEntry = { response, scrollTop: 0, folds: {} }
    // A new entry replaces the map (once per tab and response), so the store's initial `entries` is never mutated.
    set((s) => ({ entries: { ...s.entries, [tabId]: fresh } }))
    return fresh
  }
  return {
    entries: {},
    get: (tabId, response) => {
      const entry = get().entries[tabId]
      return entry && entry.response === response ? entry : undefined
    },
    setScrollTop: (tabId, response, scrollTop, mode) => {
      const entry = entryFor(tabId, response)
      entry.scrollTop = scrollTop
      entry.scrollMode = mode
    },
    setFold: (tabId, response, path, open) => {
      entryFor(tabId, response).folds[path] = open
    },
    clearTab: (tabId) =>
      set((s) => {
        if (!(tabId in s.entries)) return s
        const next = { ...s.entries }
        delete next[tabId]
        return { entries: next }
      }),
  }
})
