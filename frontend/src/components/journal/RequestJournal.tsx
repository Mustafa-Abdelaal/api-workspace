import { useState } from 'react'
import { ChevronDown, ChevronRight, Clock } from 'lucide-react'
import { useJournalStore } from '@/stores/journalStore'
import { useRequestHistoryList, useClearRequestHistory } from '@/features/history/queries/useRequestHistory'
import { JournalRow } from './JournalRow'
import type { JournalEntry } from '@/types/execution'

interface RequestJournalProps {
  defaultOpen?: boolean
  standalone?: boolean
  endpointId?: string
  onLoadIntoRun?: (entry: JournalEntry) => void
}

export function RequestJournal({ defaultOpen = false, standalone = false, endpointId, onLoadIntoRun }: RequestJournalProps) {
  // Scratchpad tabs (no endpointId) have no server-side scope to persist history
  // against and keep using the client-only journal (Phase 6.2 P1-9).
  const localEntries = useJournalStore((s) => s.entries)
  const clearJournal = useJournalStore((s) => s.clearJournal)
  const { data: serverEntries = [] } = useRequestHistoryList(endpointId)
  const clearServerHistory = useClearRequestHistory(endpointId ?? '')
  const [open, setOpen] = useState(standalone ? true : defaultOpen)

  const scoped = endpointId ? serverEntries : localEntries
  const handleClear = endpointId ? () => clearServerHistory.mutate() : clearJournal
  const label = endpointId ? 'Requests' : 'All Requests'
  const emptyDescriptionStandalone = endpointId
    ? 'Send a request to this endpoint to see it recorded here.'
    : 'Send a request to see it recorded here.'
  const emptyLabelInline = endpointId ? 'No requests yet for this endpoint.' : 'No requests yet.'

  if (standalone) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center px-3 py-2 border-b border-border shrink-0">
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">
            {label}
            {scoped.length > 0 && (
              <span className="font-mono text-muted-foreground/60 ml-1">({scoped.length})</span>
            )}
          </span>
          {scoped.length > 0 && (
            <button
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={handleClear}
              aria-label="Clear history"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          {scoped.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 px-3 text-center">
              <Clock size={20} className="text-muted-foreground/40" />
              <p className="text-xs text-muted-foreground">No requests yet</p>
              <p className="text-[11px] text-muted-foreground/70 max-w-[220px] leading-relaxed">
                {emptyDescriptionStandalone}
              </p>
            </div>
          ) : (
            scoped.map((entry) => (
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
            {label}
          </span>
          {scoped.length > 0 && (
            <span className="text-[10px] font-mono text-muted-foreground/60">
              ({scoped.length})
            </span>
          )}
          <span className="text-muted-foreground/40 ml-1 flex items-center">
            {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          </span>
        </button>
        {open && scoped.length > 0 && (
          <button
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
            onClick={handleClear}
            aria-label="Clear history"
          >
            Clear
          </button>
        )}
      </div>

      {open && (
        <div className="overflow-y-auto max-h-64">
          {scoped.length === 0 ? (
            <div className="px-3 py-4 text-xs text-muted-foreground text-center">
              {emptyLabelInline}
            </div>
          ) : (
            scoped.map((entry) => (
            <JournalRow key={entry.id} entry={entry} endpointId={endpointId} onLoadIntoRun={onLoadIntoRun} />
          ))
          )}
        </div>
      )}
    </div>
  )
}
