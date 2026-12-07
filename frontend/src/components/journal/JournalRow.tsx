import { useState } from 'react'
import { ArrowUpFromLine, Check, ChevronDown, ChevronRight, Copy, Paperclip, SquareArrowOutUpRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { JournalEntry } from '@/types/execution'
import { statusColorClass, methodColorClass, formatTimestamp } from './journalUtils'
import { JsonBlock } from '@/components/ReadableJson'
import { SaveAsExampleModal } from '@/features/request/components/SaveAsExampleModal'
import { copyToClipboard } from '@/lib/clipboard'

interface JournalRowProps {
  entry: JournalEntry
  endpointId?: string
  onLoadIntoRun?: (entry: JournalEntry) => void
  onOpenInTab?: (entry: JournalEntry) => void
  credentialKeys?: { headers: string[]; query: string[] }
  /** Name who sent it on the row; set once the endpoint's History holds more than one sender. */
  senderLabel?: string | null
  /** When true, an opened row fills its area: request collapsed to one line, response fills. */
  fill?: boolean
}

export function JournalRow({ entry, endpointId, onLoadIntoRun, onOpenInTab, credentialKeys, senderLabel, fill = false }: JournalRowProps) {
  const [expanded, setExpanded] = useState(false)
  const [requestOpen, setRequestOpen] = useState(!fill)
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  // An OAuth2 token exchange (ADR 026 §7) can't be loaded into the request or saved as
  // one of its Examples — it isn't a request to this endpoint.
  const isTokenRequest = entry.kind === 'oauth2_token'
  const canLoadIntoRun = !!onLoadIntoRun && !isTokenRequest
  const canSaveAsExample = !!endpointId && !isTokenRequest
  const headerCount = Object.keys(entry.request.headers).length
  const headerCountLabel = `${headerCount} ${headerCount === 1 ? 'header' : 'headers'}`

  return (
    <div className={cn("border-b border-border/40 last:border-0", fill && expanded && "flex flex-col flex-1 min-h-80")}>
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
        {isTokenRequest && (
          <span className="shrink-0 rounded-sm border border-border px-1 text-[10px] text-muted-foreground">
            Token request
          </span>
        )}
        <span className="font-mono text-muted-foreground flex-1 truncate min-w-0">
          {entry.url}
        </span>
        {/* Who sent it (UX-history-no-sender); old rows and projects with one sender show none. */}
        {senderLabel && (
          <span
            className="shrink-0 max-w-28 truncate text-[10px] text-muted-foreground"
            title={`Sent by ${senderLabel}`}
          >
            <span className="sr-only">Sent by </span>
            {senderLabel}
          </span>
        )}
        {/* Which login sent it (ADR 039 §8); old rows and requests without a login show none. */}
        {entry.loginName && (
          <span
            className="shrink-0 max-w-28 truncate rounded-sm border border-border px-1 text-[10px] text-muted-foreground"
            title={`Sent with the login ${entry.loginName}`}
          >
            <span className="sr-only">Login </span>
            {entry.loginName}
          </span>
        )}
        <span className="font-mono text-muted-foreground shrink-0">{entry.durationMs}ms</span>
        <span className="text-muted-foreground shrink-0 tabular-nums">
          {formatTimestamp(entry.timestamp)}
        </span>
      </button>

      {expanded && (
        <div className={cn("px-3 pb-3 flex flex-col gap-2", fill && "flex-1 min-h-0")}>
          <div>
            <div className="flex items-center justify-between">
              {fill ? (
                <button
                  type="button"
                  className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide"
                  onClick={(e) => { e.stopPropagation(); setRequestOpen((v) => !v) }}
                  aria-expanded={requestOpen}
                  aria-label={`Request${headerCount > 0 ? ` · ${headerCountLabel}` : ''}`}
                >
                  {requestOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  Request
                  {headerCount > 0 && (
                    <span className="normal-case tracking-normal"> · {headerCountLabel}</span>
                  )}
                </button>
              ) : (
                <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                  Request
                </span>
              )}
              <div className="flex items-center gap-1.5">
                {/* Open in new tab — hidden for token requests and when no handler is provided */}
                {!isTokenRequest && onOpenInTab && (
                  <button
                    className="flex items-center gap-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    onClick={(e) => { e.stopPropagation(); onOpenInTab(entry) }}
                    title="Open this request and its response in a new tab, without sending it"
                  >
                    <SquareArrowOutUpRight size={11} />
                    Open in new tab
                  </button>
                )}
                {canLoadIntoRun && (
                  <button
                    className="flex items-center gap-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    onClick={(e) => { e.stopPropagation(); onLoadIntoRun?.(entry) }}
                    title="Copy this request's values into the endpoint's Run tab, replacing what is there"
                  >
                    <ArrowUpFromLine size={11} />
                    Load into Run
                  </button>
                )}
              </div>
            </div>
            {(!fill || requestOpen) && (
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
              {entry.request.multipart && entry.request.multipart.length > 0 && (
                <table className="w-full text-xs font-mono" aria-label="Request body fields">
                  <tbody>
                    {entry.request.multipart.map((part, i) => (
                      <tr key={`${part.name}-${i}`} className="leading-5">
                        <td className="pr-3 text-muted-foreground whitespace-nowrap align-top">{part.name}</td>
                        <td className="text-foreground break-all">
                          {part.kind === 'file'
                            ? <span className="inline-flex items-center gap-1"><Paperclip size={11} aria-hidden />{part.fileName}</span>
                            : part.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {entry.request.binary && (
                <div className="text-xs font-mono text-foreground break-all">
                  <span className="inline-flex items-center gap-1"><Paperclip size={11} aria-hidden />{entry.request.binary.fileName}</span>
                </div>
              )}
              {entry.request.body && <JsonBlock text={entry.request.body} label="Request body" />}
            </div>
            )}
          </div>

          <div className={cn(fill && "flex flex-col flex-1 min-h-0")}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Response
              </span>
              <div className="flex items-center gap-1">
                {entry.response.body && (
                  <button
                    className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                    onClick={async (e) => {
                      e.stopPropagation()
                      if (!(await copyToClipboard(entry.response.body!, e.currentTarget))) return
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1500)
                    }}
                    title="Copy response body"
                    aria-label="Copy response body"
                  >
                    {copied ? <Check size={11} /> : <Copy size={11} />}
                  </button>
                )}
                {canSaveAsExample && (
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
            <div className={cn("mt-1 flex flex-col gap-1", fill && "flex-1 min-h-0")}>
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className={statusColorClass(entry.response.status)}>
                  {entry.response.status === 0 ? 'Error' : entry.response.status}{' '}
                  {entry.response.statusText}
                </span>
                <span className="text-muted-foreground">{entry.response.durationMs}ms</span>
              </div>
              {entry.response.body && <JsonBlock text={entry.response.body} label="Response body" fill={fill} />}
            </div>
          </div>
        </div>
      )}

      {canSaveAsExample && (
        <SaveAsExampleModal
          open={saveModalOpen}
          onClose={() => setSaveModalOpen(false)}
          endpointId={endpointId}
          prefill={{ request: entry.request, response: entry.response }}
          credentialKeys={credentialKeys}
        />
      )}
    </div>
  )
}
