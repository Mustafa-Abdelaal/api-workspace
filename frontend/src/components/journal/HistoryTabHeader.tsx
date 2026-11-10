import { ArrowUpRight, History } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import type { Endpoint } from '@/types/endpoint'
import type { JournalEntry } from '@/types/execution'
import { recordedStripText, type SentAgain } from '@/lib/historyTab'

interface HistoryTabHeaderProps {
  tabId: string
  endpoint: Endpoint | undefined
  entry: JournalEntry | undefined
}

/** The strip above a History tab's request panel — names the entry and its endpoint,
 *  says plainly whether the request was sent again (and when), and links back to the endpoint.
 *  Takes the place of the endpoint tab's Run/Contract/Examples/History row. */
export function HistoryTabHeader({ tabId, endpoint, entry }: HistoryTabHeaderProps) {
  const openTab = useUIStore((s) => s.openTab)
  // The tab holds the recording's own request until its first Send replaces it (`lastExecutedRequest`
  // is set when a Send actually goes out, never by a refused or stopped one), so a different one means
  // the request was sent again.
  const recorded = useExecutionStore((s) => s.recordedEntries[tabId])
  const execution = useExecutionStore((s) => s.tabs[tabId])
  // What became of that Send's History row and whether it got a response is read from the save record
  // of that very request: a later Send refused before dispatch sets an error but sends and saves nothing.
  const save = useExecutionStore((s) => s.historySaves[tabId])
  const own = save && save.request === execution?.lastExecutedRequest ? save : null
  const sentAgain: SentAgain | null =
    recorded && execution?.lastExecutedRequest && execution.lastExecutedRequest !== recorded.request
      ? { at: execution.lastExecutedAt ?? '', sending: execution.status === 'loading', failed: own?.noResponse ?? false, saved: own?.saved ?? null, settings: own?.settings ?? 'recorded' }
      : null
  const stripText = entry ? recordedStripText(entry, sentAgain) : null
  const endpointLabel = endpoint ? endpoint.name || endpoint.path : null

  return (
    <div className="h-8 shrink-0 flex items-center gap-2 px-3 border-b border-border bg-background min-w-0">
      <History size={11} className="shrink-0 text-muted-foreground" />
      <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        History
      </span>
      {entry ? (
        <span className="text-xs text-muted-foreground truncate" title={stripText ?? undefined}>
          {stripText}
        </span>
      ) : (
        <span className="text-xs text-muted-foreground truncate">History of {endpointLabel ?? 'endpoint'}</span>
      )}
      <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">Edits here aren’t saved to the endpoint</span>
      {endpoint && (
        <button
          type="button"
          className="shrink-0 flex items-center gap-1 h-6 px-2 rounded text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId: endpoint.project_id })}
          title="Open the endpoint's own tab"
        >
          <ArrowUpRight size={11} />
          Open endpoint
        </button>
      )}
    </div>
  )
}