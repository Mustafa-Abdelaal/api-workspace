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
  const clearEntries = useJournalStore((s) => s.clearEntries)
  const [open, setOpen] = useState(standalone ? true : defaultOpen)

  // Endpoint tabs only see their own requests; without an endpointId (e.g. scratchpad) fall back to the full journal.
  const scoped = endpointId ? entries.filter((e) => e.endpointId === endpointId) : entries
  // Scoped views must only clear what they show — clearing the whole journal from an endpoint-scoped
  // view would silently delete other endpoints'/projects' history the user can't currently see.
  const handleClear = endpointId ? () => clearEntries(scoped.map((e) => e.id)) : clearJournal
  const label = endpointId ? 'Requests' : 'All Requests'
  const emptyLabelStandalone = endpointId
    ? 'No requests recorded yet for this endpoint. Send a request to see it here.'
    : 'No requests recorded yet. Send a request to see it here.'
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
            <div className="px-3 py-8 text-xs text-muted-foreground text-center">
              {emptyLabelStandalone}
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
