import { useUIStore } from '@/lib/store'
import type { HttpMethod } from '@/types/endpoint'
import { METHOD_COLORS } from '@/components/MethodBadge'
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

  return (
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
  )
}
