import { useUIStore } from '@/lib/store'
import type { HttpMethod } from '@/types/endpoint'
import { METHOD_COLORS } from '@/components/MethodBadge'
import { useChangeMarks, useBaselineName } from '@/components/journal/HistoryChangesContext'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

interface MethodSelectorProps {
  tabId: string
  /** Id of a caption describing the selector (e.g. the "Not saved: managed by sync" hint). */
  describedBy?: string
}

export function MethodSelector({ tabId, describedBy }: MethodSelectorProps) {
  const method = useUIStore((s) => s.requestDrafts[tabId]?.method ?? 'GET')
  const setDraftMethod = useUIStore((s) => s.setDraftMethod)
  // A History tab marks a method that differs from its recording with a dot (null in every other tab).
  const recordedMethod = useChangeMarks()?.lines.find((l) => l.location === 'method')
  const baseline = useBaselineName()

  return (
    <div className="relative shrink-0 flex">
    <Select
      value={method}
      onValueChange={(v) => setDraftMethod(tabId, v as HttpMethod)}
    >
      <SelectTrigger
        size="sm"
        className={`w-24 font-mono text-xs font-bold border-0 rounded-none shadow-none focus:ring-0 bg-muted/40 ${METHOD_COLORS[method]}`}
        aria-label="HTTP method"
        aria-describedby={describedBy}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {HTTP_METHODS.map((m) => (
          <SelectItem key={m} value={m} className={`font-mono text-xs font-bold ${METHOD_COLORS[m]}`}>
            {m}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
    {recordedMethod && (
      <span className="pointer-events-none absolute right-1.5 top-1.5" title={`Was ${recordedMethod.from ?? ''} in ${baseline}`}>
        <span aria-hidden="true" className="block size-1.5 rounded-full bg-amber-700 dark:bg-amber-400" />
        <span className="sr-only">Changed from {baseline}, was {recordedMethod.from}</span>
      </span>
    )}
    </div>
  )
}
