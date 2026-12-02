import { create } from 'zustand'

interface EndpointSelectionState {
  ids: string[]
  anchorId: string | null
  toggle: (id: string) => void
  selectRange: (ids: string[], anchorId?: string) => void
  clear: () => void
}

export const useEndpointSelection = create<EndpointSelectionState>((set) => ({
  ids: [],
  anchorId: null,
  toggle: (id) =>
    set((s) => {
      const has = s.ids.includes(id)
      const nextIds = has ? s.ids.filter((x) => x !== id) : [...s.ids, id]
      return { ids: nextIds, anchorId: id }
    }),
  selectRange: (ids, anchorId) => set(anchorId === undefined ? { ids } : { ids, anchorId }),
  clear: () => set({ ids: [], anchorId: null }),
}))