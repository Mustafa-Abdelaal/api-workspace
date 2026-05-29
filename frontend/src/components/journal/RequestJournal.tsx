import { useState } from 'react'
import { useJournalStore } from '@/stores/journalStore'
import { JournalRow } from './JournalRow'

interface RequestJournalProps {
  defaultOpen?: boolean
}

export function RequestJournal({ defaultOpen = false }: RequestJournalProps) {
  const entries = useJournalStore((s) => s.entries)
  const clearJournal = useJournalStore((s) => s.clearJournal)
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="border-t border-border">
      <div className="flex items-center px-3 py-1 border-b border-border/50">
        <button
          className="flex items-center gap-1.5 flex-1 text-left"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Toggle history"
        >
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
            History
          </span>
          {entries.length > 0 && (
            <span className="text-[10px] font-mono text-muted-foreground/60">
              ({entries.length})
            </span>
          )}
          <span className="text-[10px] text-muted-foreground/40 ml-1">
            {open ? '▾' : '▸'}
          </span>
        </button>
        {open && entries.length > 0 && (
          <button
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
            onClick={clearJournal}
            aria-label="Clear history"
          >
            Clear
          </button>
        )}
      </div>

      {open && (
        <div className="overflow-y-auto max-h-64">
          {entries.length === 0 ? (
            <div className="px-3 py-4 text-xs text-muted-foreground text-center">
              No requests yet.
            </div>
          ) : (
            entries.map((entry) => <JournalRow key={entry.id} entry={entry} />)
          )}
        </div>
      )}
    </div>
  )
}
