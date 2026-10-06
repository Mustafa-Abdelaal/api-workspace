import { useState } from 'react'
import { ChevronDown, ChevronRight, Clock } from 'lucide-react'
import { useJournalStore } from '@/stores/journalStore'
import { useRequestHistoryList, useClearRequestHistory } from '@/features/history/queries/useRequestHistory'
import { JournalRow } from './JournalRow'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import type { JournalEntry } from '@/types/execution'

interface RequestJournalProps {
  defaultOpen?: boolean
  standalone?: boolean
  endpointId?: string
  onLoadIntoRun?: (entry: JournalEntry) => void
  /** The endpoint's credential header/query names, masked when an entry is saved as an
   *  Example — covers entries recorded before API keys were masked in History. */
  credentialKeys?: { headers: string[]; query: string[] }
}

export function RequestJournal({ defaultOpen = false, standalone = false, endpointId, onLoadIntoRun, credentialKeys }: RequestJournalProps) {
  // Scratchpad tabs (no endpointId) have no server-side scope to persist history
  // against and keep using the client-only journal (Phase 6.2 P1-9).
  const localEntries = useJournalStore((s) => s.entries)
  const clearJournal = useJournalStore((s) => s.clearJournal)
  const { data: serverEntries = [] } = useRequestHistoryList(endpointId)
  const clearServerHistory = useClearRequestHistory(endpointId ?? '')
  const [open, setOpen] = useState(standalone ? true : defaultOpen)
  const [showClearDialog, setShowClearDialog] = useState(false)

  const scoped = endpointId ? serverEntries : localEntries
  function handleClearConfirm() {
    if (endpointId) {
      clearServerHistory.mutate(undefined, { onSettled: () => setShowClearDialog(false) })
    } else {
      clearJournal()
      setShowClearDialog(false)
    }
  }
  const label = endpointId ? 'Requests' : 'All Requests'
  // Say what goes and who loses it: an endpoint's history is shared with the whole project.
  const clearMessage = endpointId
    ? `Delete all ${scoped.length} recorded requests for this endpoint? Everyone on the project loses them, and this cannot be undone.`
    : `Clear all ${scoped.length} requests from this browser's journal? This cannot be undone.`
  const emptyDescriptionStandalone = endpointId
    ? 'Send a request to this endpoint to see it recorded here.'
    : 'Send a request to see it recorded here.'
  const emptyLabelInline = endpointId ? 'No requests yet for this endpoint.' : 'No requests yet.'

  if (standalone) {
    return (
      <>
      <div className="flex flex-col h-full">
        <div className="flex items-center px-3 py-2 border-b border-border shrink-0">
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">
            {label}
            {scoped.length > 0 && (
              <span className="font-mono text-muted-foreground ml-1">({scoped.length})</span>
            )}
          </span>
          {scoped.length > 0 && (
            <button
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => setShowClearDialog(true)}
              aria-label="Clear history"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          {scoped.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 px-3 text-center">
              <Clock size={20} className="text-muted-foreground" />
              <p className="text-xs text-muted-foreground">No requests yet</p>
              <p className="text-[11px] text-muted-foreground max-w-[220px] leading-relaxed">
                {emptyDescriptionStandalone}
              </p>
            </div>
          ) : (
            scoped.map((entry) => (
            <JournalRow key={entry.id} entry={entry} endpointId={endpointId} onLoadIntoRun={onLoadIntoRun} credentialKeys={credentialKeys} />
          ))
          )}
        </div>
      </div>
      <AlertDialog open={showClearDialog} onOpenChange={setShowClearDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear history</AlertDialogTitle>
            <AlertDialogDescription>
              {clearMessage}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowClearDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleClearConfirm}
              disabled={clearServerHistory.isPending}
            >
              {clearServerHistory.isPending ? 'Clearing…' : 'Clear'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </>
    )
  }

  return (
    <>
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
            <span className="text-[10px] font-mono text-muted-foreground">
              ({scoped.length})
            </span>
          )}
          <span className="text-muted-foreground ml-1 flex items-center">
            {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          </span>
        </button>
        {open && scoped.length > 0 && (
          <button
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
            onClick={() => setShowClearDialog(true)}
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
            <JournalRow key={entry.id} entry={entry} endpointId={endpointId} onLoadIntoRun={onLoadIntoRun} credentialKeys={credentialKeys} />
          ))
          )}
        </div>
      )}
    </div>
    <AlertDialog open={showClearDialog} onOpenChange={setShowClearDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Clear history</AlertDialogTitle>
          <AlertDialogDescription>
            {clearMessage}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setShowClearDialog(false)}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={handleClearConfirm}
            disabled={clearServerHistory.isPending}
          >
            {clearServerHistory.isPending ? 'Clearing…' : 'Clear'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  )
}
