import { X, Plus } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import type { RequestHeader } from '@/types/request'

interface HeadersEditorProps {
  tabId: string
}

// Stable fallback — must be a module-level constant so Zustand's useSyncExternalStore
// receives the same array reference when the draft is absent, preventing infinite loops.
const EMPTY_HEADERS: RequestHeader[] = []

export function HeadersEditor({ tabId }: HeadersEditorProps) {
  const headers = useUIStore((s) => s.requestDrafts[tabId]?.headers ?? EMPTY_HEADERS)
  const addHeader = useUIStore((s) => s.addHeader)
  const removeHeader = useUIStore((s) => s.removeHeader)
  const updateHeader = useUIStore((s) => s.updateHeader)

  return (
    <div className="flex flex-col gap-1 p-2">
      {headers.map((header) => (
        <div key={header.id} className="flex items-center gap-2">
          <Checkbox
            id={`header-enabled-${header.id}`}
            checked={header.enabled}
            onCheckedChange={(checked) =>
              updateHeader(tabId, header.id, { enabled: checked })
            }
            aria-label="Enable header"
          />
          <Input
            className="flex-1 h-7 font-mono text-xs"
            placeholder="Header name"
            value={header.key}
            onChange={(e) => updateHeader(tabId, header.id, { key: e.target.value })}
            aria-label="Header name"
          />
          <Input
            className="flex-1 h-7 font-mono text-xs"
            placeholder="Value"
            value={header.value}
            onChange={(e) => updateHeader(tabId, header.id, { value: e.target.value })}
            aria-label="Header value"
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => removeHeader(tabId, header.id)}
            aria-label="Remove header"
          >
            <X className="w-3 h-3" />
          </Button>
        </div>
      ))}

      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs text-muted-foreground self-start mt-1 flex items-center gap-1"
        onClick={() => addHeader(tabId)}
      >
        <Plus size={11} />
        Add Header
      </Button>
    </div>
  )
}
