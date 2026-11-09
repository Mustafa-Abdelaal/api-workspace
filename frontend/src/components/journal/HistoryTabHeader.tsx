import { ArrowUpRight, History } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import type { Endpoint } from '@/types/endpoint'
import type { JournalEntry } from '@/types/execution'
import { recordedStripText } from '@/lib/historyTab'

interface HistoryTabHeaderProps {
  endpoint: Endpoint | undefined
  entry: JournalEntry | undefined
}

/** The strip above a History tab's request panel — names the entry and its endpoint,
 *  says plainly that the request is not sent again, and links back to the endpoint.
 *  Takes the place of the endpoint tab's Run/Contract/Examples/History row. */
export function HistoryTabHeader({ endpoint, entry }: HistoryTabHeaderProps) {
  const openTab = useUIStore((s) => s.openTab)
  const endpointLabel = endpoint ? endpoint.name || endpoint.path : null

  return (
    <div className="h-8 shrink-0 flex items-center gap-2 px-3 border-b border-border bg-background min-w-0">
      <History size={11} className="shrink-0 text-muted-foreground" />
      <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        History
      </span>
      {entry ? (
        <span className="text-xs text-muted-foreground truncate" title={recordedStripText(entry)}>
          {recordedStripText(entry)}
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