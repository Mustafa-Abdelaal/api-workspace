import { useState } from 'react'
import { ArrowUpFromLine, Check, Copy } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { JournalEntry } from '@/types/execution'
import { statusColorClass, methodColorClass, formatTimestamp } from './journalUtils'
import { SaveAsExampleModal } from '@/features/request/components/SaveAsExampleModal'

interface JournalRowProps {
  entry: JournalEntry
  endpointId?: string
  onLoadIntoRun?: (entry: JournalEntry) => void
}

export function JournalRow({ entry, endpointId, onLoadIntoRun }: JournalRowProps) {
  const [expanded, setExpanded] = useState(false)
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  return (
    <div className="border-b border-border/40 last:border-0">
      <button
        className="w-full flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-muted/20 transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span className={cn('font-mono w-12 shrink-0', methodColorClass(entry.method))}>
          {entry.method}
        </span>
        <span className={cn('font-mono w-10 shrink-0', statusColorClass(entry.status))}>
          {entry.status === 0 ? 'ERR' : entry.status}
        </span>
        <span className="font-mono text-muted-foreground flex-1 truncate min-w-0">
          {entry.url}
        </span>
        <span className="font-mono text-muted-foreground shrink-0">{entry.durationMs}ms</span>
        <span className="text-muted-foreground/60 shrink-0 tabular-nums">
          {formatTimestamp(entry.timestamp)}
        </span>
      </button>

      {expanded && (
        <div className="px-3 pb-3 flex flex-col gap-2">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Request
              </span>
              {onLoadIntoRun && (
                <button
                  className="flex items-center gap-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  onClick={(e) => { e.stopPropagation(); onLoadIntoRun(entry) }}
                  title="Load into Run tab"
                >
                  <ArrowUpFromLine size={11} />
                  Load into Run
                </button>
              )}
            </div>
            <div className="mt-1 flex flex-col gap-1">
              <div className="flex gap-2 text-xs font-mono">
                <span className={methodColorClass(entry.request.method)}>{entry.request.method}</span>
                <span className="text-foreground/80 break-all">{entry.request.url}</span>
              </div>
              {Object.keys(entry.request.headers).length > 0 && (
                <table className="w-full text-xs font-mono">
                  <tbody>
                    {Object.entries(entry.request.headers).map(([k, v]) => (
                      <tr key={k} className="leading-5">
                        <td className="pr-3 text-muted-foreground whitespace-nowrap align-top">{k}</td>
                        <td className="text-foreground break-all">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {entry.request.body && (
                <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-32 whitespace-pre-wrap break-all">
                  {entry.request.body}
                </pre>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Response
              </span>
              <div className="flex items-center gap-1">
                {entry.response.body && (
                  <button
                    className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                    onClick={(e) => {
                      e.stopPropagation()
                      void navigator.clipboard.writeText(entry.response.body!)
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1500)
                    }}
                    title="Copy response body"
                    aria-label="Copy response body"
                  >
                    {copied ? <Check size={11} /> : <Copy size={11} />}
                  </button>
                )}
                {endpointId && (
                  <button
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    onClick={(e) => { e.stopPropagation(); setSaveModalOpen(true) }}
                    title="Save as Example"
                  >
                    Save as Example
                  </button>
                )}
              </div>
            </div>
            <div className="mt-1 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className={statusColorClass(entry.response.status)}>
                  {entry.response.status === 0 ? 'Error' : entry.response.status}{' '}
                  {entry.response.statusText}
                </span>
                <span className="text-muted-foreground">{entry.response.durationMs}ms</span>
              </div>
              {entry.response.body && (
                <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-32 whitespace-pre-wrap break-all">
                  {entry.response.body}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      {endpointId && (
        <SaveAsExampleModal
          open={saveModalOpen}
          onClose={() => setSaveModalOpen(false)}
          endpointId={endpointId}
          prefill={{ request: entry.request, response: entry.response }}
        />
      )}
    </div>
  )
}
