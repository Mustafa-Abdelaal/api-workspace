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
}

export function MethodSelector({ tabId }: MethodSelectorProps) {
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
