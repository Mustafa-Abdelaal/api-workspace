import { useId, useState } from 'react'
import { ChevronDown, ChevronRight, History } from 'lucide-react'
import { MethodBadge } from '@/components/MethodBadge'
import { useUIStore } from '@/lib/store'
import { formatRelativeTime } from '@/lib/formatTime'
import { sendStatusClass, sendTooltip } from '@/lib/recentSends'
import { useLoadRecentSend } from '@/hooks/useLoadRecentSend'
import { cn } from '@/lib/utils'

/** Sidebar "My recent sends" (UX-postman-history-global): this user's own latest sends in the selected
 *  project (every send the store keeps), client-side only, in a section that collapses like Resources.
 *  A row is Load into Run: it opens the endpoint and restores that request. */
export function RecentSendsList({ projectId }: { projectId: string }) {
  const sends = useUIStore((s) => s.recentSends)
  const loadSend = useLoadRecentSend()
  const [isExpanded, setIsExpanded] = useState(true)
  const listId = useId()
  const shown = sends.filter((s) => s.projectId === projectId)
  if (shown.length === 0) return null

  return (
    <section className="shrink-0 flex flex-col border-t border-border/40" aria-label="My recent sends">
      <div className="h-7 px-2 flex items-center shrink-0">
        <button
          type="button"
          className="flex min-w-0 items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground uppercase tracking-wide hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setIsExpanded((v) => !v)}
          aria-expanded={isExpanded}
          aria-controls={listId}
        >
          {isExpanded ? <ChevronDown size={11} aria-hidden /> : <ChevronRight size={11} aria-hidden />}
          <History size={11} aria-hidden />
          My recent sends
          <span className="ml-0.5 normal-case tracking-normal font-normal tabular-nums">{shown.length}</span>
        </button>
      </div>
      {isExpanded && <ul id={listId} className="max-h-48 overflow-y-auto px-1 pb-1 flex flex-col gap-0.5">
        {shown.map((send) => (
          <li key={send.id}>
            <button
              type="button"
              className="w-full min-h-7 px-1.5 py-1 flex items-center gap-1.5 rounded-sm text-left hover:bg-accent/60 focus:outline-none focus-visible:bg-accent focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
              title={sendTooltip(send)}
              aria-label={`Load into Run: ${send.method} ${send.name}`}
              onClick={() => loadSend(send)}
            >
              <MethodBadge method={send.method} />
              <span className="min-w-0 flex-1 truncate text-xs">{send.name}</span>
              <span className={cn('shrink-0 text-[10px] font-mono', sendStatusClass(send.status))}>{send.status || '—'}</span>
              <span className="shrink-0 text-[10px] text-muted-foreground">{formatRelativeTime(send.sentAt)}</span>
            </button>
          </li>
        ))}
      </ul>}
    </section>
  )
}
