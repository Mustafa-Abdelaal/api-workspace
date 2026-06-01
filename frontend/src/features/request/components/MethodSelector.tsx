import { useUIStore } from '@/lib/store'
import type { HttpMethod } from '@/types/endpoint'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

const METHOD_COLOR: Record<HttpMethod, string> = {
  GET: 'text-blue-400',
  POST: 'text-green-400',
  PUT: 'text-yellow-400',
  PATCH: 'text-orange-400',
  DELETE: 'text-red-400',
}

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
        className={`w-24 font-mono text-xs font-bold border-0 rounded-none shadow-none focus:ring-0 bg-muted/40 ${METHOD_COLOR[method]}`}
        aria-label="HTTP method"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {HTTP_METHODS.map((m) => (
          <SelectItem key={m} value={m} className={`font-mono text-xs font-bold ${METHOD_COLOR[m]}`}>
            {m}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
