import { AlertTriangle, History, Undo2, X } from 'lucide-react'

interface HistoryLoadChipProps {
  /** How many rows the load changed in the tab. */
  changeCount: number
  /** What changed and what was kept, one short sentence each: tooltip and screen readers only. */
  descriptions: string[]
  /** Path warnings ("sent to a different path", "a path variable has another value"): an amber mark with the sentence on hover. */
  warnings: string[]
  onRevertAll: () => void
  onDismiss: () => void
}

const LISTED = 8

/** After History's **Load into Run**: one thin row with the History icon, a count of the rows it changed (the
 *  rows themselves are marked in the editors: the old value struck through, a revert control), and a dismiss.
 *  Click the count to put every loaded value back. All the explanation is in the tooltips. */
export function HistoryLoadChip({ changeCount, descriptions, warnings, onRevertAll, onDismiss }: HistoryLoadChipProps) {
  const listed = descriptions.slice(0, LISTED)
  const more = descriptions.length - listed.length
  const summary = [...listed, ...(more > 0 ? [`and ${more} more`] : [])].join('\n')
  return (
    <div role="status" className="shrink-0 h-7 flex items-center gap-2 px-3 border-b border-border/50 bg-background" title={summary}>
      <History size={12} aria-hidden="true" className="shrink-0 text-primary" />
      <span className="sr-only">Loaded from History. {summary}</span>
      {changeCount > 0 && (
        <button
          type="button"
          onClick={onRevertAll}
          aria-label={`${changeCount} ${changeCount === 1 ? 'change' : 'changes'} from loading. Revert all`}
          className="inline-flex items-center gap-1 h-5 px-1.5 rounded border border-amber-700/40 bg-background font-mono text-[10px] text-amber-800 hover:bg-muted dark:border-amber-400/40 dark:text-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Undo2 size={10} aria-hidden="true" />
          {changeCount}
        </button>
      )}
      {warnings.length > 0 && (
        <span className="inline-flex items-center text-amber-800 dark:text-amber-400" title={warnings.join('\n')}>
          <AlertTriangle size={12} aria-hidden="true" />
          <span className="sr-only">{warnings.join(' ')}</span>
        </span>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss the History load mark"
        title="Dismiss"
        className="ml-auto h-5 w-5 inline-flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X size={11} aria-hidden="true" />
      </button>
    </div>
  )
}
