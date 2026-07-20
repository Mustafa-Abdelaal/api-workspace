import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useJournalStore } from '@/stores/journalStore'
import { JournalRow } from './JournalRow'
import type { JournalEntry } from '@/types/execution'

interface RequestJournalProps {
  defaultOpen?: boolean
  standalone?: boolean
  endpointId?: string
  onLoadIntoRun?: (entry: JournalEntry) => void
}

export function RequestJournal({ defaultOpen = false, standalone = false, endpointId, onLoadIntoRun }: RequestJournalProps) {
  const entries = useJournalStore((s) => s.entries)
  const clearJournal = useJournalStore((s) => s.clearJournal)
  const [open, setOpen] = useState(standalone ? true : defaultOpen)

  if (standalone) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center px-3 py-2 border-b border-border shrink-0">
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">
            All Requests
            {entries.length > 0 && (
              <span className="font-mono text-muted-foreground/60 ml-1">({entries.length})</span>
            )}
          </span>
          {entries.length > 0 && (
            <button
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={clearJournal}
              aria-label="Clear history"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          {entries.length === 0 ? (
            <div className="px-3 py-8 text-xs text-muted-foreground text-center">
              No requests recorded yet. Send a request to see it here.
            </div>
          ) : (
            entries.map((entry) => (
            <JournalRow key={entry.id} entry={entry} endpointId={endpointId} onLoadIntoRun={onLoadIntoRun} />
          ))
          )}
        </div>
      </div>
    )
  }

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
            All Requests
          </span>
          {entries.length > 0 && (
            <span className="text-[10px] font-mono text-muted-foreground/60">
              ({entries.length})
            </span>
          )}
          <span className="text-muted-foreground/40 ml-1 flex items-center">
            {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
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
            entries.map((entry) => (
            <JournalRow key={entry.id} entry={entry} endpointId={endpointId} onLoadIntoRun={onLoadIntoRun} />
          ))
          )}
        </div>
      )}
    </div>
  )
}
