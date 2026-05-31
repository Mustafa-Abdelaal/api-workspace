import { X, Plus } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { VariableInput } from './VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { RequestHeader } from '@/types/request'

interface HeadersEditorProps {
  tabId: string
}

const EMPTY_HEADERS: RequestHeader[] = []

export function HeadersEditor({ tabId }: HeadersEditorProps) {
  const headers = useUIStore((s) => s.requestDrafts[tabId]?.headers ?? EMPTY_HEADERS)
  const addHeader = useUIStore((s) => s.addHeader)
  const removeHeader = useUIStore((s) => s.removeHeader)
  const updateHeader = useUIStore((s) => s.updateHeader)

  // Fetched once at this level and passed down — avoids redundant hook calls per row.
  const suggestions = useAllVariableSuggestions()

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
          <VariableInput
            value={header.key}
            onChange={(key) => updateHeader(tabId, header.id, { key })}
            suggestions={suggestions}
            placeholder="Header name"
            aria-label="Header name"
          />
          <VariableInput
            value={header.value}
            onChange={(value) => updateHeader(tabId, header.id, { value })}
            suggestions={suggestions}
            placeholder="Value"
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
