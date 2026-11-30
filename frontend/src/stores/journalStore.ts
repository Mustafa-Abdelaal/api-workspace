import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { JournalEntry } from '@/types/execution'

const MAX_ENTRIES = 50

/** Which History rows to list: the whole team's, or only the signed-in member's (UX-history-no-sender). */
export type HistorySenderView = 'everyone' | 'mine'

interface JournalState {
  entries: JournalEntry[]
  historySenderView: HistorySenderView
  setHistorySenderView: (view: HistorySenderView) => void
  addEntry: (entry: JournalEntry) => void
  clearJournal: () => void
}

export const useJournalStore = create<JournalState>()(
  persist(
    (set) => ({
      entries: [],
      historySenderView: 'everyone',

      setHistorySenderView: (historySenderView) => set({ historySenderView }),

      // `bodyBase64` (a binary response's bytes) lives in memory only: it would overflow localStorage.
      addEntry: (entry) =>
        set((s) => ({
          entries: [{ ...entry, response: { ...entry.response, bodyBase64: undefined } }, ...s.entries].slice(0, MAX_ENTRIES),
        })),

      clearJournal: () => set({ entries: [] }),
    }),
    // The scratchpad journal persists; the sender view is a session choice and starts at Everyone.
    { name: 'request-journal', partialize: (s) => ({ entries: s.entries }) },
  ),
)

export function resetJournalStore() {
  useJournalStore.setState({ entries: [], historySenderView: 'everyone' })
}
