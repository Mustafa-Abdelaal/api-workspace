import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { JournalEntry } from '@/types/execution'

const MAX_ENTRIES = 50

interface JournalState {
  entries: JournalEntry[]
  addEntry: (entry: JournalEntry) => void
  clearJournal: () => void
  clearEntries: (ids: string[]) => void
}

export const useJournalStore = create<JournalState>()(
  persist(
    (set) => ({
      entries: [],

      addEntry: (entry) =>
        set((s) => ({
          entries: [entry, ...s.entries].slice(0, MAX_ENTRIES),
        })),

      clearJournal: () => set({ entries: [] }),

      clearEntries: (ids) =>
        set((s) => ({ entries: s.entries.filter((e) => !ids.includes(e.id)) })),
    }),
    { name: 'request-journal' },
  ),
)

export function resetJournalStore() {
  useJournalStore.setState({ entries: [] })
}
