import { AlertTriangle, ArrowUpRight, Check, History, Loader2, Lock } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import type { Endpoint } from '@/types/endpoint'
import type { JournalEntry } from '@/types/execution'
import { recordedFacts, sentAgainOf, type SentAgain } from '@/lib/historyTab'

interface HistoryTabHeaderProps {
  tabId: string
  endpoint: Endpoint | undefined
  entry: JournalEntry | undefined
}

/** The thin strip above a History tab's request panel: the recording's facts (when, who, which login), a small
 *  chip once the tab has sent the request again, a lock saying edits are not saved to the endpoint, and an icon
 *  button back to the endpoint. The sentences live in tooltips. Takes the place of the endpoint tab's
 *  Run/Contract/Examples/History row. */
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
  const sent = sentAgain ? sentAgainOf(sentAgain) : null
  const endpointLabel = endpoint ? endpoint.name || endpoint.path : null
  const facts = entry ? recordedFacts(entry) : null

  return (
    <div className="h-8 shrink-0 flex items-center gap-2 px-3 border-b border-border bg-background min-w-0">
      <History size={11} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        History
      </span>
      {facts ? (
        <span className="text-xs text-muted-foreground truncate" title={`Recorded ${facts}`}>
          {facts}
          <span className="sr-only">{sent ? `. ${sent.detail}` : '. Not sent again'}</span>
        </span>
      ) : (
        <span className="text-xs text-muted-foreground truncate">{endpointLabel ?? 'endpoint'}</span>
      )}
      {sent && (
        <span
          className={`shrink-0 inline-flex items-center gap-1 h-5 px-1.5 rounded border text-[10px] font-mono ${sent.problem ? 'border-amber-700/40 text-amber-800 dark:border-amber-400/40 dark:text-amber-400' : 'border-border text-muted-foreground'}`}
          title={sent.detail}
        >
          {sent.problem ? <AlertTriangle size={10} aria-hidden="true" /> : sentAgain?.sending ? <Loader2 size={10} className="animate-spin" aria-hidden="true" /> : <Check size={10} aria-hidden="true" />}
          {sent.label}
        </span>
      )}
      <span className="ml-auto shrink-0 text-muted-foreground" title="Edits here aren’t saved to the endpoint">
        <Lock size={11} aria-hidden="true" />
        <span className="sr-only">Edits here aren’t saved to the endpoint</span>
      </span>
      {endpoint && (
        <button
          type="button"
          className="shrink-0 flex items-center justify-center h-6 w-6 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId: endpoint.project_id })}
          title="Open endpoint"
          aria-label="Open endpoint"
        >
          <ArrowUpRight size={12} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
